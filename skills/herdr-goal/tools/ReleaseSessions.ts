#!/usr/bin/env bun
// Ends Herdr worker sessions that have no work left and closes their panes, after writing what a resume needs
// (name, session id, directory) to a ledger. Also answers whether a run is at its live-session cap.
// Usage: see ReleaseSessions.help.md
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Agent = {
	name?: string;
	agent_status: string;
	pane_id: string;
	workspace_id?: string;
	cwd?: string;
	agent_session?: { value?: string };
};
export type Options = {
	prefix?: string;
	names: string[];
	cwd?: string;
	keep: string[];
	self?: string;
	idleMin: number;
};
type Skipped = { agent: Agent; why: string };

const RESTING = new Set(["done", "idle"]);

/** An agent this call is about: named, in the directory, or carrying the run's prefix */
export function matches(agent: Agent, o: Options): boolean {
	const name = agent.name ?? "";
	return (
		o.names.includes(name) ||
		(o.cwd !== undefined && agent.cwd === o.cwd) ||
		(o.prefix !== undefined && name.startsWith(o.prefix))
	);
}

const kept = (agent: Agent, o: Options) =>
	o.keep.includes(agent.name ?? "") || agent.pane_id === o.self;

/** Which matching agents to release: resting, not kept, not the caller, and idle for at least `idleMin` minutes */
export function select(
	agents: Agent[],
	o: Options,
	idleMinutes: (agent: Agent) => number | null,
): { release: Agent[]; skipped: Skipped[] } {
	const release: Agent[] = [];
	const skipped: Skipped[] = [];
	for (const agent of agents.filter((a) => matches(a, o))) {
		if (kept(agent, o)) skipped.push({ agent, why: "kept" });
		else if (!RESTING.has(agent.agent_status))
			skipped.push({ agent, why: agent.agent_status });
		else if (o.idleMin > 0) {
			const idle = idleMinutes(agent);
			if (idle === null) skipped.push({ agent, why: "idle time unknown" });
			else if (idle < o.idleMin)
				skipped.push({ agent, why: `idle ${Math.floor(idle)} min` });
			else release.push(agent);
		} else release.push(agent);
	}
	return { release, skipped };
}

/** Sessions that count toward the cap: every matching agent except the kept ones and the caller */
export const live = (agents: Agent[], o: Options) =>
	agents.filter((a) => matches(a, o) && !kept(a, o));

/** Minutes since the session's Claude transcript was last written; null when there is none (a Codex pane, say) */
function transcriptIdleMinutes(agent: Agent): number | null {
	const id = agent.agent_session?.value;
	const projects = join(homedir(), ".claude", "projects");
	if (!id || !existsSync(projects)) return null;
	for (const dir of readdirSync(projects)) {
		const file = join(projects, dir, `${id}.jsonl`);
		if (existsSync(file)) return (Date.now() - statSync(file).mtimeMs) / 60000;
	}
	return null;
}

const herdr = (...args: string[]) =>
	execFileSync("herdr", args, { encoding: "utf8" });

if (import.meta.main) {
	const a = process.argv.slice(2);
	if (a.includes("--help") || a.includes("-h")) {
		console.log(
			readFileSync(join(import.meta.dir, "ReleaseSessions.help.md"), "utf8"),
		);
		process.exit(0);
	}
	const get = (k: string) => {
		const i = a.indexOf(k);
		return i >= 0 ? a[i + 1] : undefined;
	};
	const all = (k: string) =>
		a.flatMap((v, i) => (v === k && a[i + 1] ? [a[i + 1]] : []));
	const names = all("--name");
	const cwd = get("--cwd");
	const prefix = get("--prefix");
	const check = a.includes("--check");
	const dry = a.includes("--dry-run");
	const ledger = get("--ledger");
	if (process.env.HERDR_ENV !== "1") {
		console.error("not in a Herdr pane (HERDR_ENV is not 1): refusing");
		process.exit(2);
	}
	if (!prefix && !cwd && names.length === 0) {
		console.error(
			"usage: ReleaseSessions.ts (--prefix <p> | --cwd <dir> | --name <agent> ...) [--keep <agent> ...] [--idle-min <n>] --ledger <file> [--dry-run]\n       ReleaseSessions.ts --check --prefix <p> [--cap <n>] [--keep <agent> ...]",
		);
		process.exit(2);
	}
	// A prefix sweep waits 30 idle minutes; a session named or picked by directory is released now
	const idleDefault = names.length > 0 || cwd ? 0 : 30;
	const o: Options = {
		prefix,
		names,
		cwd,
		keep: all("--keep"),
		self: process.env.HERDR_PANE_ID,
		idleMin: Number(get("--idle-min") ?? idleDefault),
	};
	const agents = (JSON.parse(herdr("agent", "list")).result?.agents ??
		[]) as Agent[];

	if (check) {
		const cap = Number(get("--cap") ?? 6);
		const now = live(agents, o);
		console.log(`${now.length} live of ${cap}`);
		for (const s of now) console.log(`  ${s.name} ${s.agent_status}`);
		process.exit(now.length >= cap ? 1 : 0);
	}

	if (!ledger && !dry) {
		console.error("--ledger <file> is required: a released session is resumed from its line there");
		process.exit(2);
	}
	const { release, skipped } = select(agents, o, transcriptIdleMinutes);
	for (const { agent, why } of skipped)
		console.log(`skip     ${agent.name ?? agent.pane_id} (${why})`);
	for (const agent of release) {
		const line = {
			released_at: new Date().toISOString(),
			name: agent.name ?? null,
			session: agent.agent_session?.value ?? null,
			cwd: agent.cwd ?? null,
			pane_id: agent.pane_id,
			workspace_id: agent.workspace_id ?? null,
		};
		if (dry) {
			console.log(`would release ${line.name ?? line.pane_id}`);
			continue;
		}
		// The ledger line lands before the pane closes: a failed close leaves a session, never a lost id
		appendFileSync(ledger as string, `${JSON.stringify(line)}\n`);
		herdr("pane", "close", agent.pane_id);
		console.log(`released ${line.name ?? line.pane_id} session=${line.session}`);
	}
	console.log(
		`${dry ? "would release" : "released"} ${release.length}, skipped ${skipped.length}`,
	);
}
