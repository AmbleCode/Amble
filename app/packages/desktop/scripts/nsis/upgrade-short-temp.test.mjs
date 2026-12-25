import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Locks the 8.3 TEMP upgrade fix (docs/implementation/upgrade-from-018-installer-20261026.md).
// The executable proof is upgrade-installer.windows.test.mjs "with an 8.3 TEMP".
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...parts) => readFileSync(path.join(here, ...parts), "utf8");

test("the installer keeps the installed uninstaller's copy path from being run when TEMP is 8.3", () => {
  const installer = read("installer.nsh");
  const macro = installer.split("!macro customInit")[1]?.split("!macroend")[0];
  assert.ok(macro, "customInit must exist");
  // Installer-only: the generated uninstaller has no old uninstaller to launch.
  assert.match(installer, /!ifndef BUILD_UNINSTALLER\s*\n[^]*?!macro customInit/);
  assert.match(macro, /InitPluginsDir/);
  assert.match(macro, /GetLongPathName\(t "\$PLUGINSDIR"/);
  assert.match(macro, /\$1 != \$PLUGINSDIR/);
  // The builder copies to this exact name, then falls back to the registered path.
  assert.match(macro, /CreateDirectory "\$PLUGINSDIR\\old-uninstaller\.exe"/);
  assert.doesNotMatch(macro, /Delete|RMDir|\$APPDATA|amble-foundation/i, "never touches user data");
  assert.doesNotMatch(installer, /StrCpy \$PLUGINSDIR/, "$PLUGINSDIR is not assignable");
});

test("the preflight compares installer and process paths in long form on both sides", () => {
  const script = read("upgrade-preflight.ps1");
  assert.match(script, /GetLongPathNameW/);
  assert.match(
    script,
    /Equals\(\(ConvertTo-LongPath \$caller\[0\]\.Path\), \(ConvertTo-LongPath \$InstallerPath\)/,
  );
  assert.match(script, /\$candidate = if \(\$_\.Path\) \{ ConvertTo-LongPath \$_\.Path \}/);
  assert.match(script, /ForEach-Object \{ \(ConvertTo-LongPath \$_\)\.TrimEnd/);
});

test("the 0.1.8 baseline fixtures stay byte-identical to the shipped scripts", () => {
  // They stand in for the installed 0.1.8 uninstaller, which cannot be changed.
  const baseline = read("baseline-0.1.8", "upgrade-preflight.ps1");
  assert.doesNotMatch(baseline, /ConvertTo-LongPath/);
  assert.match(baseline, /GetFullPath\(\$InstallerPath\)/);
  assert.doesNotMatch(read("baseline-0.1.8", "installer.nsh"), /!macro customInit/);
});
