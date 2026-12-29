#!/usr/bin/env bash
# AGY Gradient - macOS / Linux Installer
# Builds dist/, copies plugin files into ~/.gemini/config/plugins/agy-gradient,
# and optionally installs ~/.local/bin/agy-gradient-launch passing ONLY --remote-debugging-port=0.
# NEVER modifies official app bundles, app.asar, or config.json, and NEVER kills Antigravity.

set -euo pipefail

NO_SHORTCUT=0
APP_PATH=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --no-shortcut)
      NO_SHORTCUT=1
      shift
      ;;
    --app)
      APP_PATH="${2:-}"
      shift 2
      ;;
    -h|--help)
      echo "Usage: bash scripts/install.sh [--no-shortcut] [--app <path>]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BUILD_SCRIPT="$REPO_ROOT/scripts/build.mjs"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js >= 20 is required but 'node' was not found in PATH." >&2
  exit 1
fi

NODE_VER="$(node -p 'process.versions.node')"
NODE_MAJOR="${NODE_VER%%.*}"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js >= 20 is required (found v$NODE_VER)." >&2
  exit 1
fi

if [ ! -f "$BUILD_SCRIPT" ]; then
  echo "Error: Build script not found: $BUILD_SCRIPT" >&2
  exit 1
fi

echo "[AGY Gradient] Building dist/ bundle..."
node "$BUILD_SCRIPT"

TARGET_DIR="$HOME/.gemini/config/plugins/agy-gradient"
mkdir -p "$TARGET_DIR"

echo "[AGY Gradient] Installing plugin files to $TARGET_DIR ..."
for item in plugin.json package.json assets bin dist sidecars src; do
  src="$REPO_ROOT/$item"
  dst="$TARGET_DIR/$item"
  if [ ! -e "$src" ]; then
    echo "Error: Required plugin artifact missing: $src" >&2
    exit 1
  fi
  rm -rf "$dst"
  cp -R "$src" "$dst"
done

if [ -f "$TARGET_DIR/bin/agy-gradient.mjs" ]; then
  chmod +x "$TARGET_DIR/bin/agy-gradient.mjs"
fi

LAUNCHER_PATH="$HOME/.local/bin/agy-gradient-launch"
if [ "$NO_SHORTCUT" -eq 0 ]; then
  mkdir -p "$HOME/.local/bin"
  OS_NAME="$(uname -s)"
  if [ "$OS_NAME" = "Darwin" ]; then
    TARGET_APP="${APP_PATH:-Antigravity}"
    cat > "$LAUNCHER_PATH" <<EOF
#!/usr/bin/env bash
set -euo pipefail
exec open -a "$TARGET_APP" --args --remote-debugging-port=0 "\$@"
EOF
  else
    cat > "$LAUNCHER_PATH" <<EOF
#!/usr/bin/env bash
set -euo pipefail
BIN="${APP_PATH}"
if [ -z "\$BIN" ]; then
  for cand in "\$(command -v antigravity 2>/dev/null || true)" /usr/bin/antigravity /usr/local/bin/antigravity /opt/Antigravity/antigravity; do
    if [ -n "\$cand" ] && [ -x "\$cand" ]; then
      BIN="\$cand"
      break
    fi
  done
fi
if [ -z "\$BIN" ]; then
  echo "Antigravity binary not found. Launch manually with: antigravity --remote-debugging-port=0" >&2
  exit 1
fi
exec "\$BIN" --remote-debugging-port=0 "\$@"
EOF
  fi
  chmod 0755 "$LAUNCHER_PATH"
  echo "[AGY Gradient] Created dedicated launcher: $LAUNCHER_PATH"
fi

echo ""
echo "[AGY Gradient] Installation complete."
echo "  Plugin dir : $TARGET_DIR"
if [ "$NO_SHORTCUT" -eq 0 ]; then
  echo "  Launcher   : $LAUNCHER_PATH"
fi
echo "  Next step  : Restart Antigravity via $LAUNCHER_PATH when ready."
