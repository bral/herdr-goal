import { expect, test } from "bun:test";
import { type Agent, live, type Options, select } from "./ReleaseSessions";

const agent = (name: string, status: string, extra: Partial<Agent> = {}): Agent => ({
	name,
	agent_status: status,
	pane_id: `p-${name}`,
	cwd: `/wt/${name}`,
	...extra,
});
const opts = (o: Partial<Options>): Options => ({ names: [], keep: [], idleMin: 0, ...o });
const names = (list: Agent[]) => list.map((a) => a.name);

const fleet = [
	agent("run-w-a", "done"),
	agent("run-w-b", "working"),
	agent("run-w-c", "idle"),
	agent("run-w-d", "blocked"),
	agent("run-coord", "done", { pane_id: "self" }),
	agent("other-w-a", "done"),
];

test("a prefix sweep releases only resting sessions of that run, never the caller or a kept one", () => {
	const { release, skipped } = select(fleet, opts({ prefix: "run-", keep: ["run-w-c"], self: "self" }), () => 99);
	expect(names(release)).toEqual(["run-w-a"]);
	expect(skipped.map((s) => `${s.agent.name}:${s.why}`)).toEqual([
		"run-w-b:working",
		"run-w-c:kept",
		"run-w-d:blocked",
		"run-coord:kept",
	]);
});

test("the idle threshold holds back a fresh report and a session whose idle time is unknown", () => {
	const idle = (a: Agent) => (a.name === "run-w-a" ? 12 : a.name === "run-w-c" ? null : 45);
	const { release, skipped } = select(fleet, opts({ prefix: "run-w-", idleMin: 30 }), idle);
	expect(names(release)).toEqual([]);
	expect(skipped.map((s) => s.why)).toEqual(["idle 12 min", "working", "idle time unknown", "blocked"]);
});

test("a directory picks the predecessor on a branch; a name picks one session", () => {
	expect(names(select(fleet, opts({ cwd: "/wt/run-w-c" }), () => 0).release)).toEqual(["run-w-c"]);
	expect(names(select(fleet, opts({ names: ["other-w-a"] }), () => 0).release)).toEqual(["other-w-a"]);
	expect(names(select(fleet, opts({ names: ["run-w-b"] }), () => 0).release)).toEqual([]);
});

test("the cap counts working and resting sessions alike, without the caller", () => {
	expect(names(live(fleet, opts({ prefix: "run-", self: "self" })))).toEqual([
		"run-w-a",
		"run-w-b",
		"run-w-c",
		"run-w-d",
	]);
});
