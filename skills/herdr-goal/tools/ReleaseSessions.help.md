# ReleaseSessions

Ends worker sessions that have no work left and closes their panes. Before a pane closes, the tool appends one JSON line to a ledger with what a resume needs: the agent's name, its session ID, and its directory. It also checks whether a run is at its live-session cap.

An idle session is not free. Each one keeps a process tree alive and polls it. Leaving dozens of finished writer sessions open can spike machine load and cause test timeouts on subsequent pushes.

```bash
# sweep: every resting session of the run that has been idle 30 minutes or more
bun <skill-dir>/tools/ReleaseSessions.ts --prefix <run>-w- --ledger <run-dir>/released.jsonl

# a successor is about to start on a branch: end the session already in that worktree
bun <skill-dir>/tools/ReleaseSessions.ts --cwd <worktree> --ledger <run-dir>/released.jsonl

# one session, now (its pull request merged, or it waits on the user)
bun <skill-dir>/tools/ReleaseSessions.ts --name <agent> --ledger <run-dir>/released.jsonl

# before starting a worker: exit 1 when the run already has <cap> live sessions
bun <skill-dir>/tools/ReleaseSessions.ts --check --prefix <run>-w- --cap 6
```

## Flags

- `--prefix`, `--cwd`, `--name` (repeatable): selects target agents. At least one is required; an agent matching none is never touched.
- `--keep <agent>` (repeatable): never release this agent. The calling pane (`HERDR_PANE_ID`) is always kept.
- `--idle-min <n>`: release only after `n` idle minutes. Defaults to `30` for a `--prefix` sweep and `0` for `--cwd` and `--name`. Idle time is the age of the session's Claude transcript; a session with no transcript (such as a Codex pane) is skipped by a sweep and released only by `--name` or `--cwd`.
- `--ledger <file>`: required unless `--dry-run`. The line is written before the pane closes.
- `--dry-run`: print what would be released and why each other match is skipped.
- `--check --cap <n>`: count every matching session (working or resting) and exit `1` at the cap (default `6`).

Only an agent whose status is `done` or `idle` is released. `working` and `blocked` agents are skipped and named.

The tool closes the pane; it never sends `/exit`. A Claude session holding an unsent feedback draft prompts on `/exit`, and pressing Escape there discards the draft. Closing the pane ends the process while leaving drafts and transcripts intact on disk.

Closing the last pane of a worktree workspace closes the workspace and leaves the git worktree and branch on disk. That is intentional during a run. After the branch merges, remove the worktree with `git -C <repo> worktree remove <dir>`, because `herdr worktree remove` no longer finds its workspace.

## Resuming a released session

```bash
herdr workspace create --cwd <cwd from ledger> --label <name>   # prints new workspace and root pane
herdr pane run <root_pane> "unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN OPENAI_API_KEY"
herdr agent start <name> --kind claude --pane <root_pane> -- --resume <session from ledger> --model opus --permission-mode auto
```
