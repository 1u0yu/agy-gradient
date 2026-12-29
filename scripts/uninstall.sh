#!/usr/bin/env bash
# AGY Gradient - macOS / Linux Uninstaller
# Removes ~/.gemini/config/plugins/agy-gradient and ~/.local/bin/agy-gradient-launch.
# Optional --purge-data also removes sidecar_data/agy-gradient.
# NEVER modifies official app bundles, app.asar, or config.json, and NEVER kills Antigravity.

set -euo pipefail

PURGE_DATA=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --purge-data)
      PURGE_DATA=1
      shift
      ;;
    -h|--help)
      echo "Usage: bash scripts/uninstall.sh [--purge-data]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

PLUGIN_DIR="$HOME/.gemini/config/plugins/agy-gradient"
LAUNCHER_PATH="$HOME/.local/bin/agy-gradient-launch"

if [ -d "$PLUGIN_DIR" ]; then
  rm -rf "$PLUGIN_DIR"
  echo "[AGY Gradient] Removed plugin directory: $PLUGIN_DIR"
else
  echo "[AGY Gradient] Plugin directory not present: $PLUGIN_DIR"
fi

if [ -f "$LAUNCHER_PATH" ]; then
  rm -f "$LAUNCHER_PATH"
  echo "[AGY Gradient] Removed dedicated launcher: $LAUNCHER_PATH"
fi

if [ "$PURGE_DATA" -eq 1 ]; then
  for data_dir in \
    "$HOME/.gemini/sidecar_data/agy-gradient" \
    "$HOME/.gemini/antigravity/sidecar_data/agy-gradient"; do
    if [ -d "$data_dir" ]; then
      rm -rf "$data_dir"
      echo "[AGY Gradient] Purged sidecar data: $data_dir"
    fi
  done
fi

echo "[AGY Gradient] Uninstall complete. Official Antigravity files were not modified."
