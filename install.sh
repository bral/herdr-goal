#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_SRC="$SCRIPT_DIR/skills/herdr-goal"
TEMPLATES_DIR="$SCRIPT_DIR/templates"

TARGET="claude"
CUSTOM_DIR=""
CONFIG_DIR="${HERDR_GOAL_HOME:-$HOME/.config/herdr-goal}"

usage() {
  cat <<'EOF'
Install the herdr-goal skill and initialize its config directory.

Usage:
  ./install.sh [options]

Options:
  --target <claude|codex|agents|all>  Where to install the skill (default: claude)
                                        claude -> ~/.claude/skills/herdr-goal
                                        codex  -> ~/.codex/skills/herdr-goal
                                        agents -> ~/.agents/skills/herdr-goal
                                        all    -> all three locations
  --dir <path>                        Install directly to a custom skill directory
  --config-dir <path>                 Config/state directory (default: $HERDR_GOAL_HOME or ~/.config/herdr-goal)
  -h, --help                          Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target)
      TARGET="${2:?--target requires a value}"
      shift 2
      ;;
    --dir)
      CUSTOM_DIR="${2:?--dir requires a value}"
      shift 2
      ;;
    --config-dir)
      CONFIG_DIR="${2:?--config-dir requires a value}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ ! -f "$SKILL_SRC/SKILL.md" ]]; then
  echo "Error: skill source not found at $SKILL_SRC" >&2
  exit 1
fi

DESTS=()
if [[ -n "$CUSTOM_DIR" ]]; then
  DESTS+=("$CUSTOM_DIR")
else
  case "$TARGET" in
    claude) DESTS+=("$HOME/.claude/skills/herdr-goal") ;;
    codex)  DESTS+=("$HOME/.codex/skills/herdr-goal") ;;
    agents) DESTS+=("$HOME/.agents/skills/herdr-goal") ;;
    all)
      DESTS+=(
        "$HOME/.claude/skills/herdr-goal"
        "$HOME/.codex/skills/herdr-goal"
        "$HOME/.agents/skills/herdr-goal"
      )
      ;;
    *)
      echo "Error: invalid --target '$TARGET' (expected claude, codex, agents, or all)" >&2
      exit 2
      ;;
  esac
fi

install_to() {
  local dest="$1"
  mkdir -p "$dest"
  rm -rf "$dest/workflows" "$dest/references" "$dest/tools"
  cp -R "$SKILL_SRC/." "$dest/"
  chmod -R u+rwX,go+rX "$dest"

  if command -v herdr >/dev/null 2>&1; then
    local tmp_cli
    tmp_cli="$(mktemp)"
    if herdr --skill > "$tmp_cli" 2>/dev/null && [[ -s "$tmp_cli" ]]; then
      mv "$tmp_cli" "$dest/references/herdr-cli.md"
    else
      rm -f "$tmp_cli"
    fi
  fi

  echo "Installed skill -> $dest"
}

for dest in "${DESTS[@]}"; do
  install_to "$dest"
done

mkdir -p "$CONFIG_DIR"
for file in Repos.md Estimates.json; do
  if [[ ! -f "$CONFIG_DIR/$file" ]]; then
    cp "$TEMPLATES_DIR/$file" "$CONFIG_DIR/$file"
    echo "Initialized config -> $CONFIG_DIR/$file"
  else
    echo "Kept existing config -> $CONFIG_DIR/$file"
  fi
done

if [[ ! -f "$CONFIG_DIR/runs.jsonl" ]]; then
  : > "$CONFIG_DIR/runs.jsonl"
  echo "Initialized run log -> $CONFIG_DIR/runs.jsonl"
fi

echo ""
echo "Done. Check prerequisites:"
for bin in herdr claude codex bun gh; do
  if command -v "$bin" >/dev/null 2>&1; then
    echo "  [ok] $bin ($(command -v "$bin"))"
  else
    echo "  [missing] $bin"
  fi
done
echo ""
echo "Next: add your repository settings to $CONFIG_DIR/Repos.md, then run inside a Herdr pane:"
echo '  "herdr goal <task or spec path>"'
