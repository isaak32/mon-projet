#!/bin/bash
# Installe (ou met à jour) Jarvis dans ~/Applications. Aucun mot de passe requis.
set -euo pipefail
REPO="isaak32/mon-projet"
NODE_VERSION="v22.24.0"
[ "$(uname -s)" = Darwin ] || { echo "Ce script est pour Mac."; exit 1; }
case "$(uname -m)" in arm64) ARCH=arm64 ;; *) ARCH=x64 ;; esac
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"

echo "1/4  Téléchargement de Jarvis…"
get() { curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/$1" -o src.tgz; }
get "${JARVIS_BRANCH:-claude/brave-dijkstra-m6hp3z}" 2>/dev/null || get main
mkdir src && tar -xzf src.tgz -C src --strip-components 1

echo "2/4  Préparation des outils…"
NODE="node-$NODE_VERSION-darwin-$ARCH"
curl -fsSLO "https://nodejs.org/dist/$NODE_VERSION/$NODE.tar.gz"
curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | grep " $NODE.tar.gz\$" | shasum -a 256 -c - >/dev/null
tar -xzf "$NODE.tar.gz"
export PATH="$TMP/$NODE/bin:$PATH"

echo "3/4  Construction de l'app (quelques minutes)…"
cd src/jarvis
npm ci --no-audit --no-fund --loglevel=error
sips -z 256 256 icon.png --out icon256.png >/dev/null
sips -s format icns icon256.png --out icon.icns >/dev/null
node build.mjs "$ARCH"
APP="dist/Jarvis-darwin-$ARCH/Jarvis.app"
codesign --force --deep --sign - "$APP"

echo "4/4  Installation…"
osascript -e 'if application id "com.isaak32.jarvis" is running then tell application id "com.isaak32.jarvis" to quit' >/dev/null 2>&1 || true
sleep 1
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/Jarvis.app"
ditto "$APP" "$HOME/Applications/Jarvis.app"
open "$HOME/Applications/Jarvis.app"
echo "Jarvis est installé. Accepte la caméra quand ton Mac le demande."
