#!/bin/sh
# AZ Labs Groceries CLI + Agent Skill zero-clone installer (macOS & Linux, Node 18+)
# Usage: curl -fsSL https://azlabs.ai/install/groceries.sh | sh
set -eu

BASE_URL="${AZLABS_INSTALL_BASE_URL:-https://azlabs.ai/install}"
FALLBACK_RAW="https://raw.githubusercontent.com/AZLabsAI/groceries-sdk/main"
BIN_DIR="${AZLABS_BIN_DIR:-${HOME}/.local/bin}"
BIN_PATH="${BIN_DIR}/azlabs-groceries"
AGENTS_SKILL_DIR="${HOME}/.agents/skills/azlabs-groceries"
CLAUDE_SKILL_DIR="${HOME}/.claude/skills/azlabs-groceries"

# 1. Verify Node 18+
if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 18+ is required (not found on PATH)." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "parseInt(process.versions.node.split('.')[0], 10)" 2>/dev/null || echo 0)"
if [ "${NODE_MAJOR}" -lt 18 ]; then
  echo "Error: Node.js 18+ is required (found $(node -v))." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "Error: curl is required." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
cleanup() { rm -rf "${TMP_DIR}"; }
trap cleanup EXIT INT TERM

fetch_file() {
  primary="$1"
  fallback="$2"
  dest="$3"
  if curl -fsSL "${primary}" -o "${dest}" 2>/dev/null; then
    return 0
  fi
  if [ -n "${fallback}" ] && curl -fsSL "${fallback}" -o "${dest}" 2>/dev/null; then
    return 0
  fi
  echo "Error: failed to download ${primary}" >&2
  exit 1
}

# 2. Download prebuilt zero-dependency CLI & Agent Skill
fetch_file "${BASE_URL}/azlabs-groceries.mjs" "${FALLBACK_RAW}/dist/cli.mjs" "${TMP_DIR}/azlabs-groceries"
fetch_file "${BASE_URL}/SKILL.md" "${FALLBACK_RAW}/skills/azlabs-groceries/SKILL.md" "${TMP_DIR}/SKILL.md"

# 3. Install binary + skills
mkdir -p "${BIN_DIR}" "${AGENTS_SKILL_DIR}" "${CLAUDE_SKILL_DIR}"
mv "${TMP_DIR}/azlabs-groceries" "${BIN_PATH}"
chmod 0755 "${BIN_PATH}"
cp "${TMP_DIR}/SKILL.md" "${AGENTS_SKILL_DIR}/SKILL.md"
cp "${TMP_DIR}/SKILL.md" "${CLAUDE_SKILL_DIR}/SKILL.md"

# 4. Verify immediately
VERSION="$("${BIN_PATH}" --version)"
echo "Installed ${VERSION}"
echo "  CLI:    ${BIN_PATH}"
echo "  Skills: ${AGENTS_SKILL_DIR}/SKILL.md"
echo "          ${CLAUDE_SKILL_DIR}/SKILL.md"

# 5. Hint only if BIN_DIR is not on PATH
case ":${PATH}:" in
  *":${BIN_DIR}:"*) ;;
  *)
    echo ""
    if [ "${BIN_DIR}" = "${HOME}/.local/bin" ]; then
      echo 'Add to your PATH: export PATH="$HOME/.local/bin:$PATH"'
    else
      echo "Add to your PATH: export PATH=\"${BIN_DIR}:\$PATH\""
    fi
    ;;
esac

echo ""
echo "Next: export AZLABS_API_KEY=\"sk-azl-live-...\" (free key at https://azlabs.ai/dashboard)"
echo "Try:  azlabs-groceries compare \"2L Coke\""
