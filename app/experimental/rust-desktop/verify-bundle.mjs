import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const map = JSON.parse(readFileSync("desktop/build/index.bundle.map", "utf8"));
function sourcesOf(part) {
  return part.sections ? part.sections.flatMap((section) => sourcesOf(section.map)) : part.sources;
}
const sources = sourcesOf(map);
for (const path of readdirSync("../src/app", { recursive: true })) {
  if (!path.endsWith(".tsx") || /\.(test|spec)\.|\+native-intent/.test(path)) continue;
  assert.ok(
    sources.some((source) => source.endsWith("src/app/" + path)),
    path,
  );
}
for (const source of sources) {
  assert.doesNotMatch(
    source,
    /remote-desktop\/(whole-desktop|remote-app)\/(viewer|session-host|screen)\.native\.tsx$/,
  );
  assert.doesNotMatch(
    source,
    /\/(react-native-webview|expo-secure-store|electron)\/|\/src\/app\/.*\.test\.tsx$/,
  );
}

for (const file of ["keyboard-root.gpui.tsx", "sources/hardware.gpui.ts"]) {
  assert.ok(
    sources.some((source) => source.endsWith("src/keyboard/internal/" + file)),
    file,
  );
}
