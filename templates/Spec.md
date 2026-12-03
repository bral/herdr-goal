---
task: <short task title>
slug: YYYYMMDD-<short-slug>
phase: scoping
progress: 0/0
---

# <Task Title>

## Facts

- Repo: `<repo-name>` (base: `origin/main`)
- Related issue(s): `#<n>` (or free-text request)

## Decisions

- D1: <architectural or contract decision>
- D2: <boundary or failure-mode decision>

## Risk Tiers & Slices

- Slice A (`<branch-name>`): **M** — <behavior covered>
- Slice B (`<branch-name>`): **H** — <reason, e.g. touches auth/payments/high-risk path>

Merge order: Slice A -> Slice B (or "independent").

## Estimate

- Wall minutes: `<range or calibrated number>`
- Tokens by role: coordinator `<n>`, claude_writer `<n>`, codex_reviewer `<n>`, subagents `<n>`, total `<n>`
- Expected review rounds per branch: `1`
- Basis: `<2-3 similar lines from runs.jsonl, or "no prior basis">`; calibration `time=1.0`, `tokens=1.0`

## Shape (customer-facing slices only; omit for backend-only runs)

- Approved screenshots: `<paths>`
- Approval: `<date, commit hash>`
- Redirects:
  - <one line per user redirect during Phase 1>
- Deferred to phase 2:
  - <correctness items noted during Phase 1>

## Claims

- [ ] C1: <observable claim> — **Probe:** `<command or test that falsifies it>`
- [ ] C2: <observable claim> — **Probe:** `<command or test that falsifies it>`

## Goal condition

1. Every claim above is checked off with tool evidence.
2. Project checks pass in the integration checkout.
3. Other-vendor review left zero open blocking findings on the integrated hash.
4. Security pass (for H-tier / sensitive slices) left zero open Must fix or Should fix findings on that hash.
5. Work is ready to push (or pushed with PRs open and bot threads resolved per `Repos.md`), and run panes/worktrees are released.
6. Or the coordinator is blocked on a question only the user can answer and has stated it in its last message.

## Log

- `YYYY-MM-DDTHH:MM:SSZ` — Goal set.
