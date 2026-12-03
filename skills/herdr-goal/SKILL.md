---
name: herdr-goal
version: 1.0.0
description: "Coordinate multi-step engineering tasks across Claude and Codex workers in Herdr panes from inside a Herdr pane: define falsifiable claims, keep /goal on the coordinator, shape customer-facing UI before hardening, tier review ceremony by risk (L/M/H), run single-pass cross-vendor adversarial review, settle disagreements on tests, integrate in one clean checkout, and release panes. USE WHEN: herdr goal, use Herdr, herdr coordinate, fan this out in Herdr, split this across Claude and Codex, get the other model to review this in Herdr, herdr retro, review our development workflow. NOT FOR: in-harness subagents with no terminal, or any session where HERDR_ENV is not 1."
---

# Herdr Goal

Herdr is a terminal multiplexer that recognizes coding agents in its panes and exposes them through the `herdr` CLI. This skill is the coordinator doctrine on top of that CLI: one agent in one pane owns a task, starts workers in sibling panes or git worktrees, waits on them, reads their reports, has the other vendor try to break the result, and integrates accepted work in one clean checkout.

The CLI mechanics come from Herdr's own skill output, cached in `references/herdr-cli.md`.

## Configuration & State

Repo-specific notes, estimation thresholds, and run history live in `${HERDR_GOAL_HOME:-~/.config/herdr-goal}`:

- `Repos.md` — per-repo base branch, local stack start command, test suite preloads, high-risk paths, pre-commit/pre-push behavior, and whether push + PR is part of the workflow.
- `Estimates.json` — optional `wall_min` / `tokens` thresholds and calibration factors updated by `herdr retro`.
- `runs.jsonl` — append-only run metrics and retro/re-rank markers.

Read `Repos.md` for the repo in hand before writing any brief. Keep this skill body generic.

## Workflow Routing

| Workflow | Trigger | File |
|----------|---------|------|
| **Goal** | `"herdr goal <task or spec path>"`, `"use Herdr to ..."`, `"fan this out in Herdr"`, `"split this across Claude and Codex"` | `workflows/goal.md` |
| **Retro** | `"herdr retro"`, `"review our development workflow"`, `"what did recent runs teach"`; also due every 5 run lines in `runs.jsonl` | `workflows/retro.md` |

Explicit trigger only. A task that merely looks parallel does not auto-route here; outside a Herdr pane (`HERDR_ENV != 1`), fall back to your agent's native subagent/delegation tools.

**Suggest, never auto-run.** Inside a Herdr pane (`HERDR_ENV=1`), when a task splits into two or more independent claim groups, or touches auth, payments, data deletion, secrets, or anything publish-bound where a second vendor's review earns its cost, say one line before starting inline:
`This splits N ways (or: this earns a cross-vendor review); say "herdr goal" and I'll run it.`
The user's answer decides; silence means inline. Never suggest it on a quick single-worker task or an L-tier change (copy, styling, tests, docs).

## Gotchas

- **`HERDR_ENV=1` or stop.** The `herdr` CLI talks to the socket of the session that started the calling pane. Outside Herdr there is no inherited context, and the CLI may act on the user's focused pane in another window. Refuse before the first control command if `HERDR_ENV` is not `1`.
- **`agent start` on a new directory returns `agent_not_ready`: it is the folder-trust dialog, not a failure.** Both Claude and Codex ask "trust this folder?" the first time they open a path. Read the pane (`herdr agent read <name> --source visible`), and only when the text is that dialog for a directory this task created, answer it: Claude needs `herdr pane send-keys <pane> down enter` (default is "No, exit"); Codex needs `herdr pane send-keys <pane> enter`. Then `herdr agent wait <name> --until idle`. Show any other dialog to the user before sending keys. Worktrees of an already-trusted repo usually open idle with no dialog.
- **`herdr worktree create` makes a workspace, not a pane.** Its JSON carries `.result.root_pane.pane_id` and `.result.workspace.workspace_id`; start the writer in that root pane and release with `herdr worktree remove --workspace <id>`.
- **`agent prompt --wait` blocks inside the tool call.** That is the only reliable way to wait: a turn that ends while a worker runs burns one of Claude Code's `/goal` stop-hook retries (8 consecutive blocks, then the turn ends anyway). Also note that an idle `/goal` session checks in at most 3 times per goal without a new user message, so keep waits inside foreground tool calls (`agent prompt --wait` or a bounded wait loop under the tool timeout).
- **`/goal` is Claude Code's built-in, not a skill.** `herdr agent prompt <claude-worker> "/goal <condition>"` sets it on a Claude worker; Codex has no equivalent, so a Codex worker's completion condition rides in its brief and the coordinator re-prompts on gaps.
- **A long `/goal` sent by `agent prompt` arrives as a paste, not a command.** Claude Code treats typed input over roughly 800 characters as a pasted block, so `/goal` is read as plain text and never activates. Keep every `/goal` under 400 characters (for coordinator and writers). Put the full numbered checklist in the spec or brief file and point `/goal` at it: `/goal every item under "Goal condition" in <spec> holds, or ...`.
- **A condition with a subjective absolute never clears.** Words like "perfectly", "flawlessly", or "as good as possible" give the stop-hook checker nothing to falsify, so it refuses every close until the cap expires. Conditions name observable facts only: files, test counts, review verdicts, commit hashes, resources released.
- **`/goal` needs hooks enabled and a trusted workspace.** If Claude Code refuses `/goal`, stop and report before starting any worker.
- **Codex effort is a config override, not a flag:** `herdr agent start <name> --kind codex --pane <id> -- -c model_reasoning_effort=high`. The model comes from `~/.codex/config.toml`; the pane footer shows both and is the read-back.
- **Claude model is an alias after `--`:** `-- --model <alias>`. Use standard aliases (`opus`, `sonnet`) so no pinned model snapshot ID hardcodes into the skill.
- **Strip API keys from pane shells before starting subscription-billed workers.** Herdr pane shells inherit the login environment, API keys included. Run `herdr pane run <pane_id> "unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN OPENAI_API_KEY"` before `agent start`, and verify billing with `/status` if unsure.
- **Slash commands stall `--wait`.** Status commands (`/status`, `/rename`) finish without entering a `working` state, so `agent prompt ... --wait` returns `agent_prompt_stalled` even when the output is ready. Send them without `--wait` and call `agent read` right after. If the first Enter opens Claude's slash-command autocomplete menu, send one extra `herdr pane send-keys <pane> enter`.
- **Codex never commits under its sandbox.** `workspace-write` keeps `.git` read-only in both plain clones and worktrees (`index.lock: Operation not permitted`). A Codex writer writes and tests; the coordinator inspects and commits its tree. Pass `-a never` so Codex does not stall on approval dialogs.
- **`acceptEdits` is not enough for a Claude writer.** It covers file edits only; running tests and `git commit` still block on shell prompts. Launch Claude writers with `--permission-mode auto`.
- **Flags after `--` must be separate shell words.** A quoted variable holding `"--permission-mode auto"` passes as one argument and causes the agent to exit with `unknown option`.
- **`worktree create` on a repo with no open workspace also opens a primary workspace for that repo.** It is not listed in the create response; `herdr workspace list` shows it (same label as the repo, one empty pane). Close it at release so it does not outlive the task.
- **Remove the worktree before closing its root pane.** Closing the only pane of a worktree workspace closes the workspace while stranding the git worktree on disk; `herdr worktree remove` then fails with `workspace_not_found`. Always run `herdr worktree remove --workspace <id>` first (it closes the pane). If the workspace is already gone, clean up with `git -C <repo> worktree remove <dir>`.
- **`worktree remove` refuses a dirty tree.** `dirty_worktree_requires_force` means uncommitted work remains; commit or deliberately abandon it before using `--force`.
- **Gate concurrent commits where pre-commit runs the full test suite.** Running 5 heavy pre-commit suites at once spikes load and causes flaky timeouts. Where `Repos.md` says pre-commit runs the full suite, gate commits with a two-slot lock using literal paths (never a shell variable in `rmdir`, which can trip auto-mode rm safety prompts):
  acquire `/tmp/<task>-slot-1` or `/tmp/<task>-slot-2`, commit, then `rmdir /tmp/<task>-slot-1` (literal path). Never use a load-average threshold — unrelated background processes can hold load high indefinitely.
- **Serialize pushes where pre-push shares a local database.** Concurrent pushes against one local DB let tests see each other's rows. Push one branch at a time in a loop from each branch's own clean worktree.
- **Text after `❯` in an idle Claude pane is a ghost-text suggestion, never the user.** Only the user's messages in the coordinator's own conversation authorize actions.
- **A writer that backgrounds its commit ends its turn.** Tell writers to run every commit and check in the foreground and never end a turn while a background shell is running. Any command that can exceed a 10-minute Bash timeout belongs in a coordinator-managed pane (`herdr pane run`), not inside a writer's `Done when`.
- **Scoped reads.** Use `herdr agent read <name> --source recent-unwrapped --lines 80` for reports and `--source visible` for dialogs. An `idle` or `done` state means ready for input, not that the work is correct.
- **A notes fetch deletes local verdict notes.** If a repo uses `fetch.prune = true` and has no notes on the remote, `git fetch origin 'refs/notes/*:refs/notes/*'` wipes local `refs/notes/herdr-review`. Verdict notes are local only: check with `git notes --ref=herdr-review show <hash>`, never fetch notes, and keep a backup ref outside `refs/notes/` (see `workflows/goal.md`).
- **Dependent branches started together drift apart.** Cut dependent branches in merge order (once the base branch has its PR open, or with at most two unmerged branches below it) so you do not spend hours re-merging moving bases.
- **A finished session is not free; release it.** Idle agent panes keep live process trees and consume memory/CPU. Release idle sessions with `tools/ReleaseSessions.ts` (which logs the session ID for `--resume` and closes the pane without triggering Claude's `/exit` unsent-draft prompt).
- **`--timeout` on `agent wait` and `agent prompt --wait` is in milliseconds.** `--timeout 1800` times out in 1.8 seconds. Pass milliseconds (e.g. `--timeout 600000`) or omit it.
- **Headless `codex exec` waits on stdin.** If you ever run `codex exec` from a shell tool call, end the command with `< /dev/null`. Pane reviewers are unaffected.
- **Regenerate the CLI reference after upgrading Herdr:** `herdr --skill > <this-skill-dir>/references/herdr-cli.md`. The installed binary is the authority for CLI syntax.

## Bundled Tools

All tools live in `tools/` next to this `SKILL.md` and run with `bun` (zero external dependencies):

| Tool | Purpose |
|------|---------|
| `tools/ReleaseSessions.ts` | Ends idle worker sessions and closes their panes after recording agent name, session ID, and directory to a ledger for `--resume`; `--check` enforces the live-session cap. Never touches `working` or `blocked` agents or the calling pane. See `tools/ReleaseSessions.help.md`. |
| `tools/RunCost.ts` | Measures actual wall minutes and tokens per directory and role from Claude transcripts and Codex logs inside a time window; `--json` outputs the `actual` block for `runs.jsonl`. See `tools/RunCost.help.md`. |

## Examples

**Free-text task, one writer, one reviewer:**
```
User: "herdr goal add rate limiting to the upload endpoint"
-> coordinator writes claims and falsifying checks, tiers the slice (L/M/H), sets /goal on itself
-> one Claude writer in a worktree, briefed with the claims + failure-class primer; worker /goal set
-> coordinator reads report, inspects diff, runs checks
-> Codex reviewer runs one full pass to falsify each claim against the commit
-> merge into integration checkout, checks rerun, panes released, final report + run logged
```

**Spec-driven task, parallel writers:**
```
User: "herdr goal .herdr-goal/2026-upload-limits/SPEC.md"
-> claims come from the spec; independent claim groups get their own writer and worktree
-> customer-facing UI slices go through Phase 1 (shape) and get user approval before Phase 2 (harden)
-> findings loop back to the owning writer and close on proof + suites
-> claims marked closed in the spec with one-line evidence stubs; final report + cost logged
```
