# herdr-goal

A multi-agent engineering coordination skill for Herdr panes using Claude Code and Codex.

One coordinator agent in a Herdr pane owns a task end-to-end: writes falsifiable claims, tiers review rigor by risk (`L` / `M` / `H`), shapes customer-facing UI with you before hardening, fans out independent slices into git worktrees, runs a single full cross-vendor adversarial review pass, settles disagreements on real tests, integrates into one clean checkout, measures actual token/time cost, and releases every pane it created.

## What's inside

- **`skills/herdr-goal/SKILL.md`** — Skill trigger routing, Herdr/Claude/Codex operational gotchas, and tool index.
- **`skills/herdr-goal/workflows/goal.md`** — Full Goal coordination doctrine:
  - **Shape first, then harden** (Phase 0 constraints -> Phase 1 rough UI walkthrough & approval -> Phase 2 frozen-shape hardening)
  - **Risk tiers (`L` / `M` / `H`)** so copy/doc tweaks don't pay the same ceremony as auth or payments
  - **Behavior-sliced worktrees** built in merge order with a 14-class failure primer appended to every writer brief
  - **Single-pass cross-vendor adversarial review** (`Claude` writes -> `Codex` reviews at `xhigh`, and vice versa) with `Files read:` coverage checks, mutation probes, and deterministic proof-based fix closure
  - **In-family security pass** for sensitive claim groups (auth, payments, deletion, secrets, publish-bound)
- **`skills/herdr-goal/workflows/retro.md`** — Periodic workflow retro (every 5 runs or on demand): tracks escaped defects, merge speed, ranked improvement candidates, and estimate calibration.
- **`skills/herdr-goal/tools/ReleaseSessions.ts`** — Releases idle worker sessions cleanly (recording session IDs for `--resume`) and enforces the live-session cap.
- **`skills/herdr-goal/tools/RunCost.ts`** — Measures actual wall minutes and tokens per directory/role from Claude transcripts and Codex logs.
- **`templates/`** — Starter `Repos.md`, `Estimates.json`, and `Spec.md`.

## Prerequisites

- **Required:** `herdr` CLI (running inside a Herdr pane with `HERDR_ENV=1`) and `claude` CLI (Claude Code)
- **Recommended:** `codex` CLI (for cross-vendor review / writing), `bun` (to run `ReleaseSessions.ts` and `RunCost.ts`), `gh` CLI (if your repo workflow pushes branches and opens PRs)

## Install

Replace `<OWNER>/herdr-goal` below with your repository slug once published.

### Option 1: Hand it to your agent (easiest)

Paste this into Claude Code, Codex, or any coding agent:

> Install the `herdr-goal` skill from `https://github.com/<OWNER>/herdr-goal`: clone it to a temp directory, run `./install.sh --target claude` (or `--target all` if I use both Claude and Codex), and verify `~/.config/herdr-goal/Repos.md` was created. Then help me add my current repository to `~/.config/herdr-goal/Repos.md`.

### Option 2: `skills` CLI (cross-agent)

```bash
npx skills add <OWNER>/herdr-goal
```

Then initialize your config directory:

```bash
mkdir -p ~/.config/herdr-goal
# Copy templates/Repos.md and templates/Estimates.json from the repo into ~/.config/herdr-goal/
```

### Option 3: Claude Code Plugin Marketplace

Inside Claude Code:

```
/plugin marketplace add <OWNER>/herdr-goal
/plugin install herdr-goal@herdr-goal
```

Then copy `templates/Repos.md` and `templates/Estimates.json` to `~/.config/herdr-goal/`.

### Option 4: Manual / Script

```bash
git clone https://github.com/<OWNER>/herdr-goal.git
cd herdr-goal
./install.sh --target claude   # or: --target codex | --target agents | --target all
```

`install.sh` copies the skill cleanly, refreshes `references/herdr-cli.md` from your local `herdr --skill` binary if installed, and initializes `~/.config/herdr-goal/{Repos.md,Estimates.json,runs.jsonl}` without overwriting existing files.

## Configure a repository

Edit `~/.config/herdr-goal/Repos.md` (override directory with `HERDR_GOAL_HOME`) to add your repo's base branch, test commands, local dev server command, high-risk paths, and whether `herdr goal` should stop at `ready-to-push` or open PRs. See [`templates/Repos.md`](templates/Repos.md).

## Usage

Open a fresh Claude Code session **inside a Herdr pane** (`HERDR_ENV=1`) in your repository and say:

```
herdr goal add rate limiting to the upload endpoint
```

Or point it at a spec file (see [`templates/Spec.md`](templates/Spec.md)):

```
herdr goal .herdr-goal/upload-rate-limit/SPEC.md
```

After 5 runs (or anytime you want to inspect escaped bugs, bottlenecks, and calibrate estimates):

```
herdr retro
```

## Verify bundled tools

```bash
bun test skills/herdr-goal/tools/
```

## License

MIT
