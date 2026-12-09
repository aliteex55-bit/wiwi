#!/usr/bin/env bash
# Compiles LiveKit's server for macOS from its source, because LiveKit publishes no macOS download.
# Needs a Mac with the Xcode command line tools, Go and Node. Used by the GitHub Actions build.
#
#   scripts/build-livekit-mac.sh arm64|amd64 OUTPUT_FILE
set -euo pipefail
ARCH="$1"
OUT="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$HERE/package.json').config.livekitVersion")"
CLANG_ARCH=$([ "$ARCH" = amd64 ] && echo x86_64 || echo arm64)

WORK="$(mktemp -d)"
cd "$WORK"
export GOTOOLCHAIN=auto GOFLAGS=-modcacherw
SRC="$(go mod download -json "github.com/livekit/livekit-server@v$VERSION" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).Dir))')"
cp -R "$SRC" src
chmod -R u+w src
cd src
# LiveKit reads CPU statistics through C on macOS, so this is a cgo build with Apple's compiler.
CGO_ENABLED=1 GOOS=darwin GOARCH="$ARCH" CC="clang -arch $CLANG_ARCH" \
  go build -trimpath -ldflags '-s -w' -o "$OUT" ./cmd/server
rm -rf "$WORK"
file "$OUT"
