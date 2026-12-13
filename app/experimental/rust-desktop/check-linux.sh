#!/usr/bin/env bash
# Run in a disposable, clean checkout with app dependencies already built.
set -euo pipefail
cd "$(dirname "$0")/../.."
test ! -e packages/app/gpui
cp -R experimental/rust-desktop/packages/. packages/
cd packages/app/gpui
mv app.experimental.json app.json
npm ci --ignore-scripts --no-audit --no-fund
export PASEO_RENDERER=gpui RN_GPUI_JS_ENGINE=v8 RN_GPUI_DEV_MODE=0
export RN_GPUI_AUTOLINK_MANIFEST="$PWD/desktop/autolink/autolink.json"
export RN_GPUI_AUTOLINK_CMAKE="$PWD/desktop/autolink/autolink.cmake"
export RN_GPUI_BUNDLE="$PWD/desktop/build/index.bundle"
export RN_GPUI_ASSETS_DIR="$PWD/desktop/build/assets/assets"
mkdir -p desktop/build
node node_modules/@react-native-gpui/cli/bin/react-native-gpui.js autolink
node node_modules/react-native/cli.js bundle --platform desktop --entry-file index.js \
  --config desktop/metro.config.js --dev false --max-workers 2 \
  --bundle-output "$RN_GPUI_BUNDLE" --sourcemap-output "$RN_GPUI_BUNDLE.map" \
  --assets-dest desktop/build/assets
node ../../../experimental/rust-desktop/verify-bundle.mjs
node node_modules/@react-native-gpui/v8/scripts/fetch-binaries.mjs
node node_modules/@react-native-gpui/v8/scripts/fetch-binaries.mjs --verify
cargo test --locked --manifest-path desktop/Cargo.toml
node ../../../experimental/rust-desktop/package-linux.mjs "${1:?output directory}"
