import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "runcost-"));
const put = (rel: string, lines: object[]) => {
	const f = join(root, rel);
	mkdirSync(dirname(f), { recursive: true });
	writeFileSync(f, `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
};
const call = (id: string, ts: string, usage: object, content: object[] = []) => ({
	type: "assistant",
	timestamp: ts,
	requestId: `req-${id}`,
	message: { id, usage, content },
});
const head = (cwd: string, sessionId: string, entrypoint = "cli") => ({ type: "user", cwd, sessionId, entrypoint });

// Coordinator: one call written twice, one call before the window, one call whose usage sits only in iterations.
put("claude/projects/-w-repo/S1.jsonl", [
	head("/w/repo", "S1"),
	call("m1", "2026-10-27T01:00:01Z", { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20 }),
	call("m1", "2026-10-27T01:00:02Z", { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20 }),
	call("m0", "2026-10-26T23:00:00Z", { input_tokens: 1000, output_tokens: 1000 }),
	call("m3", "2026-10-27T02:00:00Z", {
		input_tokens: 0,
		output_tokens: 0,
		cache_read_input_tokens: 0,
		cache_creation_input_tokens: 0,
		iterations: [{ input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 }],
	}),
]);
put("claude/projects/-w-repo/S2.jsonl", [head("/w/repo", "S2"), call("m9", "2026-10-27T03:00:00Z", { input_tokens: 50 })]);
put("claude/projects/-w-repo/S1/subagents/agent-x.jsonl", [
	head("/w/repo", "S1"),
	call("m5", "2026-10-27T03:00:00Z", { input_tokens: 7, output_tokens: 3 }),
]);
put("claude/projects/-w-repo-old/Y.jsonl", [head("/w/repo-old", "Y"), call("m7", "2026-10-27T03:00:00Z", { input_tokens: 70 })]);
put("claude/projects/-w-wt-a/W1.jsonl", [
	head("/w/wt/a", "W1"),
	call("m6", "2026-10-27T04:00:00Z", { input_tokens: 2, output_tokens: 8, cache_read_input_tokens: 40 }),
]);
put("claude/projects/-w-wt-c/R1.jsonl", [
	head("/w/wt/c", "R1"),
	{ type: "custom-title", customTitle: "x1-rev-c", sessionId: "R1" },
	call("m4", "2026-10-27T04:00:00Z", { input_tokens: 4 }),
]);
put("claude/projects/-w-wt-a-apps-web/H1.jsonl", [
	head("/w/wt/a/apps/web", "H1", "sdk-cli"),
	call("m8", "2026-10-27T04:00:00Z", { input_tokens: 5 }),
]);
// Codex reviewer: per-response records, one written twice and one after the window.
const rec = (id: string, ts: string, usage: object) => ({ type: "token_usage_record", timestamp: ts, payload: { response_id: id, usage } });
put("codex/sessions/2026/10/27/rollout-a.jsonl", [
	{ type: "session_meta", payload: { cwd: "/w/wt/b" } },
	{ type: "turn_context", payload: { cwd: "/w/wt/b", sandbox_policy: { type: "read-only" } } },
	rec("r1", "2026-10-27T03:00:00Z", { input_tokens: 100, cached_input_tokens: 60, output_tokens: 10 }),
	rec("r1", "2026-10-27T03:00:00Z", { input_tokens: 100, cached_input_tokens: 60, output_tokens: 10 }),
	rec("r2", "2026-10-27T13:00:00Z", { input_tokens: 999 }),
]);
// Codex writer with no records: the cumulative total inside the window minus the last one before it.
const count = (ts: string, input: number, cached: number, output: number) => ({
	type: "event_msg",
	timestamp: ts,
	payload: { type: "token_count", info: { total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output } } },
});
put("codex/archived_sessions/rollout-b.jsonl", [
	{ type: "session_meta", payload: { cwd: "/w/wt/b" } },
	{ type: "turn_context", payload: { cwd: "/w/wt/b", sandbox_policy: { type: "workspace-write" } } },
	count("2026-10-26T22:00:00Z", 100, 50, 10),
	count("2026-10-27T05:00:00Z", 300, 150, 30),
	count("2026-10-27T05:00:01Z", 300, 150, 30),
]);

test("RunCost sums each call once, inside the window, per directory and role", () => {
	const r = Bun.spawnSync(
		[
			process.execPath,
			join(import.meta.dir, "RunCost.ts"),
			...["--since", "2026-10-27T00:00:00Z", "--until", "2026-10-27T12:00:00Z"],
			...["--coord", "/w/repo", "--dir", "/w/wt/*", "--session", "S1", "--json"],
		],
		{ env: { ...process.env, CLAUDE_CONFIG_DIR: join(root, "claude"), CODEX_HOME: join(root, "codex") } },
	);
	expect(r.exitCode).toBe(0);
	const out = JSON.parse(r.stdout.toString());
	expect(out.wall_min).toBe(720);
	expect(out.roles.coordinator).toEqual({ input: 11, cache_read: 103, cache_write: 24, output: 7, total: 145 });
	expect(out.roles.codex_reviewer).toEqual({ input: 40, cache_read: 60, cache_write: 0, output: 10, total: 110 });
	expect(out.roles.codex_writer).toEqual({ input: 100, cache_read: 100, cache_write: 0, output: 20, total: 220 });
	expect(out.actual).toEqual({
		wall_min: 720,
		tokens: {
			coordinator: 145,
			subagents: 10,
			claude_writer: 50,
			headless: 5,
			codex_reviewer: 110,
			codex_writer: 220,
			claude_reviewer: 4,
			total: 544,
		},
	});
	expect(out.rows.map((x: { dir: string; role: string }) => `${x.dir} ${x.role}`)).toEqual([
		"/w/repo coordinator",
		"/w/repo subagents",
		"/w/wt/a claude_writer",
		"/w/wt/a headless",
		"/w/wt/b codex_reviewer",
		"/w/wt/b codex_writer",
		"/w/wt/c claude_reviewer",
	]);
	expect(out.skipped).toEqual({ sessions: 1, tokens: { input: 50, cache_read: 0, cache_write: 0, output: 0, total: 50 } });
});
