# RunCost

Measures actual wall time and tokens for one Goal run. It reads Claude Code transcripts and Codex session logs for every session started in the run's directories and sums API usage inside a time window. It prints totals per directory and role, then per role, then a grand total.

```bash
bun <skill-dir>/tools/RunCost.ts \
  --since <iso> [--until <iso>] \
  --coord <coordinator checkout> [--session <coordinator session id> ...] \
  [--dir <worktree> ... | --dir '<worktrees parent>/*'] [--json]
```

## Flags

- `--since`, `--until`: time window in ISO 8601 with an offset or `Z`. `--until` defaults to now. `wall_min` is the window's length.
- `--coord`: the coordinator's repo checkout. Claude sessions started there count as `coordinator`.
- `--session`: the coordinator's own Claude session ID (repeatable). When set, every other Claude session started in `--coord` is excluded (so unrelated sessions in the same checkout are not counted). The count and tokens excluded are printed to stderr. The coordinator's subagents follow its session ID. Find the ID in the transcript filename under `~/.claude/projects/<checkout-as-dashes>/`.
- `--dir` (repeatable): a worktree or other directory the run used. A value ending in `/*` (quoted so the shell does not expand it) reports each child directory on its own row and matches children removed during the run, whose transcripts outlive the worktree.
- `--json`: prints the full JSON result. Its `actual` field matches the `runs.jsonl` `actual` schema: `{"wall_min", "tokens": {"<role>": n, "total": n}}`.

A session belongs to the directory it started in (its first `cwd`), so a session started in a subdirectory (`<worktree>/apps/web`) counts toward that worktree, and one that later `cd`s elsewhere keeps its home. The longest matching `--coord` or `--dir` wins.

## Roles

| Role | Which sessions |
|------|----------------|
| `coordinator` | Claude main sessions started in `--coord` |
| `claude_writer` | Claude main sessions started in a `--dir` |
| `claude_reviewer` | Same, when the session's `/rename` name contains `-rev` (e.g. `app42-rev-a`); without the name, a reviewer counts as a writer |
| `subagents` | Every `subagents/*.jsonl` transcript of an included session (security passes, Agent-tool subagents) |
| `headless` | Claude sessions whose entrypoint is `sdk-*` (hooks and `claude -p` started in that directory) |
| `codex_writer` | Codex sessions with a writable sandbox (`workspace-write`, `danger-full-access`) |
| `codex_reviewer` | Codex sessions with `read-only` sandbox |

**Tokens** are `input + cache_read + cache_write + output`. Estimates in the run spec and `runs.jsonl` use the same sum so estimates and actuals compare like with like. Cache reads usually dominate because every call re-reads context.

## How each source is counted

- **Claude:** `~/.claude/projects/<dir>/*.jsonl` and `<session>/subagents/*.jsonl` (or under `$CLAUDE_CONFIG_DIR`). Each assistant line carries `message.usage` (`input_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens`). Calls are deduplicated by `message.id` and `requestId`. When `usage.iterations` is present, it wins over top-level zeros.
- **Codex:** `~/.codex/sessions/**/rollout-*.jsonl` and `archived_sessions/` (or under `$CODEX_HOME`). `cwd` comes from `session_meta`, sandbox mode from `turn_context`. Each `token_usage_record` is counted once by `response_id`, falling back to cumulative `token_count` deltas when records are absent. `input` is `input_tokens - cached_input_tokens`.

Only files modified since `--since` are scanned.

## Exit codes

| Exit | Meaning |
|------|---------|
| `0` | Report printed |
| `2` | Usage error: missing or unparsable `--since`, `--until`, or `--coord` |

**Not measured:** model calls outside Claude Code and Codex (PR review bots or external review CLIs), Codex runs under a different `CODEX_HOME`, and sessions started in directories omitted from `--dir`. Check the run spec's Log for every directory a pane opened.
