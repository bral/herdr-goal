#!/usr/bin/env bun
// Actual wall time and tokens for one Herdr run: every Claude Code transcript and Codex session log whose session
// started in the run's directories, counted inside a time window, per directory and role, plus a grand total.
// Usage: see RunCost.help.md
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

type Tokens = {
	input: number;
	cache_read: number;
	cache_write: number;
	output: number;
	total: number;
};
type Usage = Record<string, number | undefined>;
// biome-ignore lint/suspicious/noExplicitAny: transcript lines are foreign JSON, read field by field
type Line = Record<string, any>;
type Scope = { base: string; each: boolean; coord: boolean };

const a = process.argv.slice(2);
if (a.includes("--help") || a.includes("-h")) {
	console.log(readFileSync(join(import.meta.dir, "RunCost.help.md"), "utf8"));
	process.exit(0);
}
const get = (k: string) => {
	const i = a.indexOf(k);
	return i >= 0 ? a[i + 1] : undefined;
};
const all = (k: string) =>
	a.flatMap((v, i) => (v === k && a[i + 1] ? [a[i + 1]] : []));
const since = Date.parse(get("--since") ?? "");
const untilArg = get("--until");
const until = untilArg ? Date.parse(untilArg) : Date.now();
const coord = get("--coord");
if (Number.isNaN(since) || Number.isNaN(until) || !coord) {
	console.error(
		"usage: RunCost.ts --since <iso> [--until <iso>] --coord <checkout> [--dir <path>|'<parent>/*' ...] [--session <id> ...] [--json]",
	);
	process.exit(2);
}
const sessions = new Set(all("--session"));
const strip = (p: string) => p.replace(/\/+$/, "");
const scopes: Scope[] = [
	{ base: strip(coord), each: false, coord: true },
	...all("--dir").map((d) =>
		d.endsWith("/*")
			? { base: strip(d.slice(0, -2)), each: true, coord: false }
			: { base: strip(d), each: false, coord: false },
	),
];

const zero = (): Tokens => ({
	input: 0,
	cache_read: 0,
	cache_write: 0,
	output: 0,
	total: 0,
});
function add(t: Tokens, input: number, cacheRead: number, cacheWrite: number, output: number) {
	t.input += input;
	t.cache_read += cacheRead;
	t.cache_write += cacheWrite;
	t.output += output;
	t.total += input + cacheRead + cacheWrite + output;
}
function sum(into: Tokens, t: Tokens) {
	add(into, t.input, t.cache_read, t.cache_write, t.output);
}
// Codex input_tokens includes the cached part (OpenAI usage semantics).
// shortcut: cache_write_input_tokens was 0 in every log seen (2026-10-27), so whether input_tokens also includes it is unverified; recheck once it is nonzero
const codexAdd = (t: Tokens, u: Usage) =>
	add(
		t,
		(u.input_tokens ?? 0) - (u.cached_input_tokens ?? 0),
		u.cached_input_tokens ?? 0,
		u.cache_write_input_tokens ?? 0,
		u.output_tokens ?? 0,
	);

// Longest base wins; a '<parent>/*' scope reports each child directory on its own row.
function place(cwd: string) {
	let best: Scope | undefined;
	for (const s of scopes)
		if ((cwd === s.base || cwd.startsWith(`${s.base}/`)) && (!best || s.base.length > best.base.length))
			best = s;
	if (!best) return undefined;
	const child = cwd.slice(best.base.length + 1).split("/")[0];
	return { dir: best.each && child ? `${best.base}/${child}` : best.base, coord: best.coord };
}
const inWindow = (ts: unknown) => {
	const t = Date.parse(String(ts));
	return t >= since && t <= until;
};
// A file untouched since the window opened has no line in it.
const fresh = (f: string) => {
	try {
		return statSync(f).mtimeMs >= since;
	} catch {
		return false;
	}
};
function* lines(f: string): Generator<Line> {
	for (const l of readFileSync(f, "utf8").split("\n")) {
		if (!l) continue;
		try {
			yield JSON.parse(l);
		} catch {} // a live session's last line can be half-written
	}
}

const rows = new Map<string, { dir: string; role: string; sessions: number; tokens: Tokens }>();
function record(dir: string, role: string, t: Tokens) {
	if (!t.total) return;
	const k = `${dir}\t${role}`;
	const r = rows.get(k) ?? { dir, role, sessions: 0, tokens: zero() };
	r.sessions++;
	sum(r.tokens, t);
	rows.set(k, r);
}
const skipped = { sessions: 0, tokens: zero() };

// Claude Code: <config>/projects/<cwd with every non-alphanumeric as '-'>/<session>.jsonl, subagents under <session>/subagents/.
// The encoded prefix only narrows the scan; each file's own cwd decides.
const claudeRoot = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects");
const prefixes = scopes.map((s) => s.base.replace(/[^a-zA-Z0-9]/g, "-"));
const seenMsg = new Set<string>();
for (const d of existsSync(claudeRoot) ? readdirSync(claudeRoot) : []) {
	if (!prefixes.some((p) => d.startsWith(p))) continue;
	for (const e of readdirSync(join(claudeRoot, d), { recursive: true }) as string[]) {
		if (!/^[^/]+\.jsonl$|^[^/]+\/subagents\/[^/]+\.jsonl$/.test(e)) continue;
		const f = join(claudeRoot, d, e);
		if (!fresh(f)) continue;
		let cwd: string | undefined;
		let sid: string | undefined;
		let entry: string | undefined;
		let title = "";
		const calls: [string, Tokens][] = [];
		for (const o of lines(f)) {
			cwd ??= o.cwd;
			sid ??= o.sessionId;
			entry ??= o.entrypoint;
			if (o.type === "custom-title") title = o.customTitle ?? "";
			const m = o.message;
			if (o.type !== "assistant" || !m?.usage || !inWindow(o.timestamp)) continue;
			// One API call is written as one line per content block, each repeating the same usage.
			const t = zero();
			// The top-level fields can be all zero while iterations carries the call (seen 2026-10-27), so iterations wins.
			const parts: Usage[] = m.usage.iterations?.length ? m.usage.iterations : [m.usage];
			for (const p of parts)
				add(t, p.input_tokens ?? 0, p.cache_read_input_tokens ?? 0, p.cache_creation_input_tokens ?? 0, p.output_tokens ?? 0);
			calls.push([`${m.id}:${o.requestId}`, t]);
		}
		const at = cwd && place(cwd);
		if (!at) continue;
		const t = zero();
		for (const [k, c] of calls) {
			if (seenMsg.has(k)) continue;
			seenMsg.add(k);
			sum(t, c);
		}
		if (at.coord && sessions.size && !sessions.has(sid ?? "")) {
			if (t.total) {
				skipped.sessions++;
				sum(skipped.tokens, t);
			}
			continue;
		}
		const role = e.includes("/subagents/")
			? "subagents"
			: entry?.startsWith("sdk") // hooks and `claude -p` started in that directory
				? "headless"
				: at.coord
					? "coordinator"
					: /-rev(-|$)/.test(title) // the Goal workflow's /rename, e.g. app42-rev-a; a writer may never call Edit (Bash heredocs)
						? "claude_reviewer"
						: "claude_writer";
		record(at.dir, role, t);
	}
}

// Codex: <home>/sessions/YYYY/MM/DD/rollout-*.jsonl (and archived_sessions/). token_usage_record is one line per
// response, and only it carries the response that triggers a compaction; older logs fall back to the cumulative token_count.
const codexHome = process.env.CODEX_HOME ?? join(homedir(), ".codex");
const seenResp = new Set<string>();
for (const root of ["sessions", "archived_sessions"].map((r) => join(codexHome, r))) {
	if (!existsSync(root)) continue;
	for (const e of readdirSync(root, { recursive: true }) as string[]) {
		const f = join(root, e);
		if (!e.endsWith(".jsonl") || !fresh(f)) continue;
		let cwd: string | undefined;
		let writer = false;
		let hasRecords = false;
		const recs: [string, Usage][] = [];
		let before: Usage | undefined;
		let last: Usage | undefined;
		for (const o of lines(f)) {
			const p = o.payload ?? {};
			if (o.type === "session_meta" || o.type === "turn_context") cwd ??= p.cwd;
			if (o.type === "turn_context" && p.sandbox_policy?.type && p.sandbox_policy.type !== "read-only")
				writer = true;
			if (o.type === "token_usage_record") {
				hasRecords = true;
				if (inWindow(o.timestamp) && p.usage) recs.push([p.response_id, p.usage]);
			} else if (p.type === "token_count" && p.info?.total_token_usage) {
				const ts = Date.parse(o.timestamp);
				if (ts < since) before = p.info.total_token_usage;
				else if (ts <= until) last = p.info.total_token_usage;
			}
		}
		const at = cwd && place(cwd);
		if (!at) continue;
		const t = zero();
		if (hasRecords) {
			for (const [id, u] of recs) {
				if (seenResp.has(id)) continue;
				seenResp.add(id);
				codexAdd(t, u);
			}
		} else if (last) {
			const delta: Usage = {};
			for (const k of Object.keys(last)) delta[k] = (last[k] ?? 0) - (before?.[k] ?? 0);
			codexAdd(t, delta);
		}
		record(at.dir, writer ? "codex_writer" : "codex_reviewer", t);
	}
}

const sorted = [...rows.values()].sort((x, y) => x.dir.localeCompare(y.dir) || x.role.localeCompare(y.role));
const roles: Record<string, Tokens> = {};
const total = zero();
for (const r of sorted) {
	roles[r.role] ??= zero();
	sum(roles[r.role], r.tokens);
	sum(total, r.tokens);
}
const wallMin = Math.round((until - since) / 60000);
const out = {
	since: new Date(since).toISOString(),
	until: new Date(until).toISOString(),
	wall_min: wallMin,
	rows: sorted,
	roles,
	total,
	skipped,
	// the shape the run line's "actual" field takes
	actual: {
		wall_min: wallMin,
		tokens: { ...Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, v.total])), total: total.total },
	},
};
if (a.includes("--json")) {
	console.log(JSON.stringify(out, null, 2));
} else {
	const n = (v: number) => v.toLocaleString("en-US");
	const cols = (t: Tokens) =>
		[t.input, t.cache_read, t.cache_write, t.output, t.total].map((v) => n(v).padStart(14)).join("");
	const head = ["input", "cache_read", "cache_write", "output", "total"].map((h) => h.padStart(14)).join("");
	const w = Math.max(20, ...sorted.map((r) => r.dir.length));
	console.log(`window ${out.since} .. ${out.until}  wall_min ${wallMin}\n`);
	console.log(`${"dir".padEnd(w)}  ${"role".padEnd(16)}${"sessions".padStart(9)}${head}`);
	for (const r of sorted)
		console.log(`${r.dir.padEnd(w)}  ${r.role.padEnd(16)}${String(r.sessions).padStart(9)}${cols(r.tokens)}`);
	console.log(`\n${"role".padEnd(w + 18)}${"".padStart(9)}${head}`);
	for (const [k, v] of Object.entries(roles)) console.log(`${k.padEnd(w + 18)}${"".padStart(9)}${cols(v)}`);
	console.log(`${"TOTAL".padEnd(w + 18)}${"".padStart(9)}${cols(total)}`);
}
if (skipped.sessions)
	console.error(
		`skipped ${skipped.sessions} Claude session(s) started in ${coord} that are not a --session: ${skipped.tokens.total.toLocaleString("en-US")} tokens`,
	);
