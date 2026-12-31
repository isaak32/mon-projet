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

echo "1/5  Téléchargement de Jarvis…"
get() { curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/$1" -o src.tgz; }
get "${JARVIS_BRANCH:-claude/brave-dijkstra-m6hp3z}" 2>/dev/null || get main
mkdir src && tar -xzf src.tgz -C src --strip-components 1

echo "2/5  Préparation des outils…"
NODE="node-$NODE_VERSION-darwin-$ARCH"
curl -fsSLO "https://nodejs.org/dist/$NODE_VERSION/$NODE.tar.gz"
curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | grep " $NODE.tar.gz\$" | shasum -a 256 -c - >/dev/null
tar -xzf "$NODE.tar.gz"
export PATH="$TMP/$NODE/bin:$PATH"

echo "3/5  Construction de l'app (quelques minutes)…"
cd src/jarvis
npm ci --no-audit --no-fund --loglevel=error
sips -z 256 256 icon.png --out icon256.png >/dev/null
sips -s format icns icon256.png --out icon.icns >/dev/null
node build.mjs "$ARCH"
APP="dist/Jarvis-darwin-$ARCH/Jarvis.app"
codesign --force --deep --sign - "$APP"

echo "4/5  Écoute et voix de Jarvis (620 Mo, la première fois seulement)…"
VOICE="$HOME/Library/Application Support/Jarvis/modeles"
BASE="https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models"
if [ ! -f "$VOICE/parakeet/tokens.txt" ]; then
  NAME="sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8"
  curl -fL --progress-bar "$BASE/$NAME.tar.bz2" -o "$TMP/voix.tar.bz2"
  curl -fsSL "$BASE/silero_vad.onnx" -o "$TMP/silero_vad.onnx"
  (cd "$TMP" && shasum -a 256 -c - >/dev/null) <<SUMS
45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d  voix.tar.bz2
9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6  silero_vad.onnx
SUMS
  tar -xjf "$TMP/voix.tar.bz2" -C "$TMP"
  mkdir -p "$VOICE"
  mv "$TMP/silero_vad.onnx" "$VOICE/"
  rm -rf "$VOICE/parakeet"
  mv "$TMP/$NAME" "$VOICE/parakeet"
fi

if [ ! -f "$VOICE/supertonic/tts.json" ]; then
  NAME="sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
  curl -fL --progress-bar "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$NAME.tar.bz2" -o "$TMP/parole.tar.bz2"
  (cd "$TMP" && echo "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427  parole.tar.bz2" | shasum -a 256 -c - >/dev/null)
  tar -xjf "$TMP/parole.tar.bz2" -C "$TMP"
  rm -rf "$VOICE/supertonic"
  mv "$TMP/$NAME" "$VOICE/supertonic"
fi

echo "5/5  Installation…"
osascript -e 'if application id "com.isaak32.jarvis" is running then tell application id "com.isaak32.jarvis" to quit' >/dev/null 2>&1 || true
sleep 1
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/Jarvis.app"
ditto "$APP" "$HOME/Applications/Jarvis.app"
open "$HOME/Applications/Jarvis.app"
echo "Jarvis est installé. Accepte la caméra et le micro quand ton Mac le demande."
