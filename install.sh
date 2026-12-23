#!/usr/bin/env sh
set -eu

REPO_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
PLUGIN_DST="$HOME/.config/omarchy/plugins/nosos.encoding"
BIN_DST="$HOME/.local/bin/encode-lab"
DESKTOP_DST="$HOME/.local/share/applications/encode-lab.desktop"

# Omarchy rejects symlinked plugin directories, so install real files.
if [ -L "$PLUGIN_DST" ]; then
    rm "$PLUGIN_DST"
fi
mkdir -p "$PLUGIN_DST"
rm -f "$PLUGIN_DST"/*.qml "$PLUGIN_DST"/*.js "$PLUGIN_DST"/*.py "$PLUGIN_DST"/manifest.json
cp "$REPO_DIR"/plugin/EncodingLab.qml \
   "$REPO_DIR"/plugin/codecs.js \
   "$REPO_DIR"/plugin/aead.py \
   "$REPO_DIR"/plugin/manifest.json \
   "$PLUGIN_DST"/

mkdir -p "$(dirname "$BIN_DST")" "$(dirname "$DESKTOP_DST")"
cat > "$BIN_DST" <<EOF
#!/usr/bin/env sh
exec quickshell -p "$REPO_DIR/shell.qml"
EOF
chmod +x "$BIN_DST"

cat > "$DESKTOP_DST" <<EOF
[Desktop Entry]
Version=1.0
Name=Encode Lab
Comment=Encode, decode, hash, auto-detect, chain transforms, and run classical & authenticated ciphers (AES-GCM, ChaCha20-Poly1305)
Exec=$BIN_DST
Icon=accessories-text-editor
Terminal=false
Type=Application
Categories=Utility;
StartupNotify=false
EOF

if command -v omarchy >/dev/null 2>&1; then
    omarchy plugin validate "$PLUGIN_DST"
fi
echo "Installed Encode Lab plugin to $PLUGIN_DST"
