#!/usr/bin/env bash
set -euo pipefail

REPO="walterlion-a11y/petenna-ide-pets"
VSIX_URL="https://github.com/${REPO}/releases/latest/download/petenna-ide-pets-0.1.0.vsix"
AG_ZIP_URL="https://github.com/${REPO}/releases/latest/download/petenna-antigravity-plugin-0.1.0.zip"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo ""
echo "[Petenna] Installing Photorealistic AI Coding Pets..."

VSIX_PATH="$TMP_DIR/petenna-ide-pets-0.1.0.vsix"
INSTALLED_IDES=()

for cli in cursor code windsurf trae; do
  if command -v "$cli" >/dev/null 2>&1; then
    if [ ! -f "$VSIX_PATH" ]; then
      echo "Downloading VSIX extension..."
      curl -fsSL "$VSIX_URL" -o "$VSIX_PATH"
    fi
    echo "Installing into $cli ..."
    "$cli" --install-extension "$VSIX_PATH" --force >/dev/null
    INSTALLED_IDES+=("$cli")
  fi
done

INSTALLED_AG=0
if [ -d "$HOME/.gemini" ]; then
  AG_ZIP="$TMP_DIR/petenna-antigravity-plugin-0.1.0.zip"
  AG_DEST="$HOME/.gemini/config/plugins/petenna-pet"
  echo "Downloading Antigravity MCP App plugin..."
  curl -fsSL "$AG_ZIP_URL" -o "$AG_ZIP"
  rm -rf "$AG_DEST"
  mkdir -p "$AG_DEST"
  unzip -oq "$AG_ZIP" -d "$AG_DEST"
  INSTALLED_AG=1
fi

echo ""
echo "=== Petenna Installation Summary ==="
if [ ${#INSTALLED_IDES[@]} -gt 0 ]; then
  echo "  [OK] IDE Sidebar Extension installed for: ${INSTALLED_IDES[*]}"
  echo "       Click the Paw icon in your Activity Bar to meet your 5 HD pets!"
else
  echo "  [--] No Cursor / VS Code CLI found in PATH. Download the .vsix from GitHub Releases and install via 'Install from VSIX...'."
fi
if [ "$INSTALLED_AG" -eq 1 ]; then
  echo "  [OK] Antigravity Plugin installed at: $HOME/.gemini/config/plugins/petenna-pet"
  echo "       Open '+' in the Antigravity side pane and select 'Petenna 萌宠'!"
fi
echo ""
echo "Want to turn YOUR OWN real cat or dog photo into a coding & desktop pet?"
echo "  -> https://www.petenna.com/pets/?utm_source=ide_installer_unix"
echo ""
