#!/bin/sh
# Test the Blood engine (unit and property tests), compile it to WebAssembly and assemble the site in dist/.
# Usage: tools/build.sh [version]   (version stamps the service worker cache; default "dev-<time>")
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
version=${1:-dev-$(date +%s)}
cd "$root"
blood test
blood test -k "random play" --seeds 300
blood build learner.root --target wasm32-unknown-unknown --emit cdylib -o web/learner.wasm
rm -rf "$root/dist"
cp -R "$root/web" "$root/dist"
sed "s/__BUILD__/$version/" "$root/web/sw.js" > "$root/dist/sw.js"
echo "built dist/ ($version)"
