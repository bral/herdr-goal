# Herdr Goal — Repository Configuration

Add one section per repository you run `herdr goal` against. The coordinator reads this file before writing any brief.

<!-- Example entry — copy and adjust for each repo -->

## my-app

- **Path:** `~/Projects/my-app`
- **Base branch:** `origin/main`
- **Workflow end state:** `ready-to-push` (or `push-and-pr` if you want the coordinator to push branches, open PRs, and resolve bot threads)
- **Local stack start:** `bun run dev` (single command, no port collisions; required for Phase 1 Shape)
- **Test commands:**
  - Unit / integration: `bun test`
  - Typecheck / lint: `bun run typecheck && bun run lint`
- **Pre-commit behavior:** `staged-only` (or `full-suite` — enables the two-slot commit lock for concurrent writers)
- **Pre-push behavior:** `shared-db` (serializes pushes one branch at a time) or `isolated`
- **High-risk paths (always H tier):**
  - `src/auth/**`
  - `src/payments/**`
  - `migrations/**`
- **Rule docs to include in reviewer briefs:**
  - `AGENTS.md`
  - `docs/SECURITY.md`
- **Model overrides (optional):**
  - Coordinator: `opus` (or `sonnet`)
  - Claude writer: `opus`
  - Codex reviewer effort: `xhigh`
- **Notes:**
  - Any repo-specific test preloads, migration numbering conventions, or local database quirks.
