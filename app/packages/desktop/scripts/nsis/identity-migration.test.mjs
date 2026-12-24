import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import nodeTest from "node:test";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// ADR-0092 (Amble install identity) and the 2026-11-06 Amble executable rename. The PowerShell fixtures run Windows PowerShell and real
// shell links, so they run on Windows only; the template-pin checks run everywhere.
const windowsOnly = process.platform === "win32" ? nodeTest : nodeTest.skip;
const test = nodeTest;

const here = path.dirname(fileURLToPath(import.meta.url));
const nsis = (name) => path.join(here, name);
const installerNsh = readFileSync(nsis("installer.nsh"), "utf8");
const require = createRequire(import.meta.url);
const ps = path.join(
  process.env.SystemRoot ?? "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

function runPowerShell(source, timeout = 60_000) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "amble-identity-ps-"));
  const file = path.join(dir, "harness.ps1");
  // Windows PowerShell 5.1 reads a BOM-less script as ANSI.
  writeFileSync(file, `\uFEFF${source}`);
  try {
    const result = spawnSync(ps, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file], {
      encoding: "utf8",
      timeout,
    });
    assert.ifError(result.error);
    return { code: result.status, output: result.stdout.trim(), stderr: result.stderr.trim() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---- Template pins: the keep-shortcuts handoff depends on electron-builder internals.

function builderRoot() {
  return path.dirname(
    require.resolve("app-builder-lib/package.json", { paths: [path.join(here, "..", "..")] }),
  );
}

function builderTemplate(...segments) {
  return readFileSync(path.join(builderRoot(), "templates", "nsis", ...segments), "utf8");
}

test("the installer hooks the exact electron-builder template points it relies on", () => {
  const version = JSON.parse(
    readFileSync(path.join(builderRoot(), "package.json"), "utf8"),
  ).version;
  assert.equal(version, "26.18.0", "re-validate scripts/nsis/installer.nsh before a builder bump");
  const section = builderTemplate("installSection.nsh");
  const util = builderTemplate("include", "installUtil.nsh");
  const installer = builderTemplate("include", "installer.nsh");
  // $appExe is built from the NEW executable name and drives keepShortcuts.
  assert.match(section, /StrCpy \$appExe "\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}"/);
  assert.match(section, /\$\{andIf\} \$\{FileExists\} "\$appExe"\s+StrCpy \$keepShortcuts "true"/);
  assert.match(util, /\$\{andIf\} \$\{FileExists\} "\$appExe"\s+StrCpy \$0 "\$0 --keep-shortcuts"/);
  // The uninstall result hook replaces the default handling, which this file repeats.
  assert.match(
    util,
    /!ifmacrodef customUnInstallCheck\s+!insertmacro customUnInstallCheck\s+Return/,
  );
  assert.match(util, /MessageBox MB_OK\|MB_ICONEXCLAMATION "\$\(uninstallFailed\): \$R0"/);
  // DisplayIcon is written from $appExe after the old install is removed.
  assert.match(installer, /"DisplayIcon" "\$appExe,0"/);
  // customCheckAppRunning runs before keepShortcuts is decided.
  assert.ok(section.indexOf("CHECK_APP_RUNNING") < section.indexOf("keepShortcuts"));
});

test("the installer keeps the old executable visible until the old install is removed", () => {
  assert.match(installerNsh, /!define AMBLE_LEGACY_EXECUTABLE "Amble Foundation\.exe"/);
  assert.match(installerNsh, /!define AMBLE_PREVIOUS_EXECUTABLE "Amble\.exe"/);
  const check = installerNsh.slice(installerNsh.indexOf("!macro customCheckAppRunning"));
  const handoff = check.slice(check.indexOf("ambleCheckDone:"));
  // Either older executable counts as a legacy install; Amble.exe (the newer old name) wins.
  assert.match(
    handoff,
    /\$\{If\} \$\{FileExists\} "\$INSTDIR\\\$\{AMBLE_PREVIOUS_EXECUTABLE\}"\s+StrCpy \$AmbleOldExe "\$INSTDIR\\\$\{AMBLE_PREVIOUS_EXECUTABLE\}"\s+\$\{ElseIf\} \$\{FileExists\} "\$INSTDIR\\\$\{AMBLE_LEGACY_EXECUTABLE\}"\s+StrCpy \$AmbleOldExe "\$INSTDIR\\\$\{AMBLE_LEGACY_EXECUTABLE\}"/,
  );
  assert.match(handoff, /StrCpy \$appExe "\$AmbleOldExe"/);
  assert.match(
    handoff,
    /\$AmbleOldExe != ""\s+\$\{AndIfNot\} \$\{FileExists\} "\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}"/,
  );
  const restore = installerNsh.slice(installerNsh.indexOf("!macro customUnInstallCheck"));
  assert.match(restore, /StrCpy \$appExe "\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}"/);
  // The default failure handling must survive the override.
  assert.match(restore, /Uninstall was not successful\. Uninstaller error code/);
  assert.match(restore, /SetErrorLevel 2\s+Quit/);
  // Shortcut and firewall migration run from customInstall, only for a legacy install.
  const install = installerNsh.slice(
    installerNsh.indexOf("!macro customInstall"),
    installerNsh.indexOf("!macro customUnInstall\n"),
  );
  assert.match(install, /\$AmbleLegacyInstall == "true"/);
  assert.match(install, /amble-retarget-shortcuts\.ps1/);
  assert.match(install, /amble-migrate-firewall\.ps1/);
  // Each migration runs once per older executable name.
  for (const script of ["amble-retarget-shortcuts", "amble-migrate-firewall"]) {
    for (const old of ["AMBLE_PREVIOUS_EXECUTABLE", "AMBLE_LEGACY_EXECUTABLE"]) {
      assert.ok(
        install.includes(
          `${script}.ps1" -OldExe "$INSTDIR\\\${${old}}" -NewExe "$INSTDIR\\\${APP_EXECUTABLE_FILENAME}"`,
        ),
        `${script} runs for ${old}`,
      );
    }
  }
});

test("the uninstaller never deletes user data and the Add/Remove key stays the same", () => {
  const config = readFileSync(path.join(here, "..", "..", "electron-builder.yml"), "utf8");
  assert.doesNotMatch(config, /deleteAppDataOnUninstall/);
  assert.doesNotMatch(config, /^\s+guid:/m);
  assert.doesNotMatch(installerNsh, /RMDir \/r[^\n]*APPDATA/i);
});

test("both migration scripts exist and are packaged by the installer include", () => {
  assert.ok(existsSync(nsis("retarget-shortcuts.ps1")));
  assert.ok(existsSync(nsis("migrate-firewall.ps1")));
  assert.match(
    installerNsh,
    /AMBLE_RETARGET_SHORTCUTS "\$\{__FILEDIR__\}\\retarget-shortcuts\.ps1"/,
  );
  assert.match(installerNsh, /AMBLE_MIGRATE_FIREWALL "\$\{__FILEDIR__\}\\migrate-firewall\.ps1"/);
});

// ---- Shortcut retargeting against real .lnk files.

function linkHarness(workingDirectory, body) {
  return `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AmbleTestLnk {
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct PROPERTYKEY { public Guid fmtid; public uint pid; }
  [StructLayout(LayoutKind.Sequential)] struct PROPVARIANT { public ushort vt; public ushort r1; public ushort r2; public ushort r3; public IntPtr p; public IntPtr p2; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore { void GetCount(out uint c); void GetAt(uint i, out PROPERTYKEY k); void GetValue(ref PROPERTYKEY k, out PROPVARIANT v); void SetValue(ref PROPERTYKEY k, ref PROPVARIANT v); void Commit(); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHGetPropertyStoreFromParsingName(string path, IntPtr bc, int flags, ref Guid iid, out IPropertyStore store);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT value);
  public static void Set(string path, string id) {
    Guid iid = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"); IPropertyStore s;
    SHGetPropertyStoreFromParsingName(path, IntPtr.Zero, 2, ref iid, out s);
    var k = new PROPERTYKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
    var v = new PROPVARIANT { vt = 31, p = Marshal.StringToCoTaskMemUni(id) };
    try { s.SetValue(ref k, ref v); s.Commit(); }
    finally { PropVariantClear(ref v); Marshal.ReleaseComObject(s); }
  }
  public static string Get(string path) {
    Guid iid = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"); IPropertyStore s;
    SHGetPropertyStoreFromParsingName(path, IntPtr.Zero, 2, ref iid, out s);
    var k = new PROPERTYKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
    try {
      PROPVARIANT v; s.GetValue(ref k, out v);
      try { return v.vt == 31 ? Marshal.PtrToStringUni(v.p) : null; }
      finally { PropVariantClear(ref v); }
    } finally { Marshal.ReleaseComObject(s); }
  }
}
'@
$shell = New-Object -ComObject WScript.Shell
function New-Link([string]$Path, [string]$Target, [string]$Arguments = '', [string]$Aumid = '') {
  $link = $shell.CreateShortcut($Path)
  $link.TargetPath = $Target
  $link.Arguments = $Arguments
  $link.WorkingDirectory = ${quote(workingDirectory)}
  $link.Description = 'Amble fixture'
  $link.IconLocation = "$Target,0"
  $link.Save()
  if ($Aumid) { [AmbleTestLnk]::Set($Path, $Aumid) }
}
function Read-Link([string]$Path) {
  $link = $shell.CreateShortcut($Path)
  [pscustomobject]@{ Target = $link.TargetPath; Arguments = $link.Arguments; Directory = $link.WorkingDirectory; Description = $link.Description; Icon = $link.IconLocation; Aumid = [AmbleTestLnk]::Get($Path) }
}
${body}
`;
}

windowsOnly(
  "retargets surviving shortcuts and pins to the new executable and keeps their identity",
  () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "amble-identity-lnk-"));
    try {
      const install = path.join(root, "Programs", "Amble Foundation");
      const pinned = path.join(root, "pinned");
      const desktop = path.join(root, "desktop");
      const other = path.join(root, "other");
      for (const d of [install, pinned, desktop, other]) mkdirSync(d, { recursive: true });
      const oldExe = path.join(install, "Amble Foundation.exe");
      const newExe = path.join(install, "Amble.exe");
      const unrelated = path.join(other, "Notepad.exe");
      const aumid = "net.lyrestudio.lyre.desktop";
      const result = runPowerShell(
        linkHarness(
          install,
          `
New-Link ${quote(path.join(pinned, "Amble.lnk"))} ${quote(oldExe)} '--from-pin' ${quote(aumid)}
New-Link ${quote(path.join(desktop, "Amble.lnk"))} ${quote(oldExe)} '' ${quote(aumid)}
New-Link ${quote(path.join(desktop, "Mine.lnk"))} ${quote(oldExe)} '--open-project C:\\work'
New-Link ${quote(path.join(desktop, "Other.lnk"))} ${quote(unrelated)}
New-Link ${quote(path.join(desktop, "AlreadyNew.lnk"))} ${quote(newExe)} '' ${quote(aumid)}
$out = & ${quote(nsis("retarget-shortcuts.ps1"))} -OldExe ${quote(oldExe)} -NewExe ${quote(newExe)} -SearchDirectory ${quote(pinned)},${quote(desktop)}
$state = [ordered]@{
  summary = "$out"
  pin = Read-Link ${quote(path.join(pinned, "Amble.lnk"))}
  desktop = Read-Link ${quote(path.join(desktop, "Amble.lnk"))}
  mine = Read-Link ${quote(path.join(desktop, "Mine.lnk"))}
  other = Read-Link ${quote(path.join(desktop, "Other.lnk"))}
  already = Read-Link ${quote(path.join(desktop, "AlreadyNew.lnk"))}
}
$state | ConvertTo-Json -Depth 4 -Compress
`,
        ),
      );
      assert.equal(result.code, 0, result.stderr || result.output);
      const state = JSON.parse(result.output);
      assert.equal(state.summary, "retargeted=3 failed=0");
      const samePath = (a, b) => a.toLowerCase() === b.toLowerCase();
      assert.ok(samePath(state.pin.Target, newExe), state.pin.Target);
      assert.equal(state.pin.Arguments, "--from-pin");
      assert.equal(state.pin.Description, "Amble fixture");
      assert.ok(samePath(state.pin.Directory, install));
      assert.ok(samePath(state.pin.Icon, `${newExe},0`), state.pin.Icon);
      assert.equal(state.pin.Aumid, aumid, "a pin must keep its AppUserModelID");
      assert.ok(samePath(state.desktop.Target, newExe));
      assert.equal(state.desktop.Aumid, aumid);
      assert.ok(samePath(state.mine.Target, newExe));
      assert.equal(state.mine.Arguments, "--open-project C:\\work");
      assert.ok(samePath(state.other.Target, unrelated), "an unrelated shortcut is untouched");
      assert.ok(samePath(state.already.Target, newExe));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

windowsOnly("a pin made on Amble.exe is retargeted to Amble.exe and keeps its identity", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-identity-lnk-"));
  try {
    const install = path.join(root, "Programs", "Amble");
    const pinned = path.join(root, "pinned");
    for (const d of [install, pinned]) mkdirSync(d, { recursive: true });
    const oldExe = path.join(install, "Amble.exe");
    const newExe = path.join(install, "Amble.exe");
    const aumid = "net.lyrestudio.lyre.desktop";
    const result = runPowerShell(
      linkHarness(
        install,
        `
New-Link ${quote(path.join(pinned, "Amble.lnk"))} ${quote(oldExe)} '--from-pin' ${quote(aumid)}
$out = & ${quote(nsis("retarget-shortcuts.ps1"))} -OldExe ${quote(oldExe)} -NewExe ${quote(newExe)} -SearchDirectory ${quote(pinned)}
[ordered]@{ summary = "$out"; pin = Read-Link ${quote(path.join(pinned, "Amble.lnk"))} } | ConvertTo-Json -Depth 4 -Compress
`,
      ),
    );
    assert.equal(result.code, 0, result.stderr || result.output);
    const state = JSON.parse(result.output);
    assert.equal(state.summary, "retargeted=1 failed=0");
    assert.equal(state.pin.Target.toLowerCase(), newExe.toLowerCase());
    assert.equal(state.pin.Arguments, "--from-pin");
    assert.equal(state.pin.Aumid, aumid, "a pin must keep its AppUserModelID");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

windowsOnly("creates nothing: a shortcut the user deleted stays deleted", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-identity-lnk-"));
  try {
    const desktop = path.join(root, "desktop");
    mkdirSync(desktop);
    const result = runPowerShell(
      `& ${quote(nsis("retarget-shortcuts.ps1"))} -OldExe ${quote("C:\\x\\Amble.exe")} -NewExe ${quote("C:\\x\\Amble.exe")} -SearchDirectory ${quote(desktop)},${quote(path.join(root, "missing"))}`,
    );
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.output, "retargeted=0 failed=0");
    assert.equal(
      runPowerShell(`(Get-ChildItem -LiteralPath ${quote(desktop)} | Measure-Object).Count`).output,
      "0",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---- Firewall rule migration against mocked NetSecurity cmdlets.

function firewallRun({
  rules,
  elevated = true,
  newRules = [],
  oldProgram = "C:\\L\\Amble Foundation.exe",
}) {
  const result = runPowerShell(`
$ErrorActionPreference = 'Stop'
$global:created = @()
$global:rules = @'
${JSON.stringify(rules)}
'@ | ConvertFrom-Json
$global:newRules = @'
${JSON.stringify(newRules)}
'@ | ConvertFrom-Json
function Test-Elevated { ${elevated ? "$true" : "$false"} }
function Get-NetFirewallApplicationFilter { [CmdletBinding()] param([string]$Program)
  $all = @($global:rules) + @($global:newRules)
  foreach ($rule in $all) { if ($rule -and $rule.Program -ieq $Program) { [pscustomobject]@{ Rule = $rule } } }
}
function Get-NetFirewallRule { [CmdletBinding()] param([Parameter(ValueFromPipeline = $true)]$InputObject)
  process { $InputObject.Rule }
}
function Get-NetFirewallPortFilter { [CmdletBinding()] param([Parameter(ValueFromPipeline = $true)]$InputObject)
  process { [pscustomobject]@{ Protocol = $InputObject.Protocol; LocalPort = $InputObject.LocalPort } }
}
function New-NetFirewallRule { param($DisplayName, $Direction, $Action, $Program, $Profile, $Protocol, $LocalPort)
  $global:created += [pscustomobject]@{ DisplayName = $DisplayName; Direction = $Direction; Action = $Action; Program = $Program; Profile = $Profile; Protocol = $Protocol; LocalPort = "$LocalPort" }
}
$out = & ${quote(nsis("migrate-firewall.ps1"))} -OldExe ${quote(oldProgram)} -NewExe 'C:\\L\\Amble.exe'
[pscustomobject]@{ output = "$out"; created = @($global:created) } | ConvertTo-Json -Depth 4 -Compress
`);
  assert.equal(result.code, 0, result.stderr || result.output);
  return JSON.parse(result.output);
}

const oldRule = (overrides = {}) => ({
  Program: "C:\\L\\Amble Foundation.exe",
  Enabled: "True",
  Direction: "Inbound",
  Action: "Allow",
  Profile: "Private",
  Protocol: "TCP",
  LocalPort: "Any",
  ...overrides,
});

windowsOnly("mirrors an existing inbound allow rule onto the new program when elevated", () => {
  const state = firewallRun({ rules: [oldRule(), oldRule({ Protocol: "UDP" })] });
  assert.equal(state.output, "created=2");
  assert.deepEqual(
    state.created.map(({ Program, Profile, Protocol, Direction, Action }) => ({
      Program,
      Profile,
      Protocol,
      Direction,
      Action,
    })),
    [
      {
        Program: "C:\\L\\Amble.exe",
        Profile: "Private",
        Protocol: "TCP",
        Direction: "Inbound",
        Action: "Allow",
      },
      {
        Program: "C:\\L\\Amble.exe",
        Profile: "Private",
        Protocol: "UDP",
        Direction: "Inbound",
        Action: "Allow",
      },
    ],
  );
});

windowsOnly("mirrors a rule keyed to the Amble.exe of a Amble build onto Amble.exe", () => {
  const state = firewallRun({
    oldProgram: "C:\\L\\Amble.exe",
    rules: [oldRule({ Program: "C:\\L\\Amble.exe" })],
  });
  assert.equal(state.output, "created=1");
  assert.equal(state.created[0].Program, "C:\\L\\Amble.exe");
  assert.equal(state.created[0].DisplayName, "Amble");
});

windowsOnly("never creates a rule the user did not already have", () => {
  for (const rules of [
    [],
    [oldRule({ Action: "Block" })],
    [oldRule({ Enabled: "False" })],
    [oldRule({ Direction: "Outbound" })],
  ]) {
    const state = firewallRun({ rules });
    assert.equal(state.output, "skipped=no-existing-allow-rule");
    assert.equal(state.created.length, 0);
  }
});

windowsOnly("does nothing without elevation and does not duplicate a new-path rule", () => {
  const notElevated = firewallRun({ rules: [oldRule()], elevated: false });
  assert.equal(notElevated.output, "skipped=not-elevated");
  assert.equal(notElevated.created.length, 0);
  const duplicate = firewallRun({
    rules: [oldRule()],
    newRules: [oldRule({ Program: "C:\\L\\Amble.exe" })],
  });
  assert.equal(duplicate.output, "created=0");
  assert.equal(duplicate.created.length, 0);
});

// ---- 0.1.10 additions: gaps found by the 0.1.9 Windows VM gate.

test("a deleted Desktop shortcut stays deleted and the old uninstaller is removed", () => {
  // Recorded before the old uninstall runs, from the registered shortcut name.
  const check = installerNsh.slice(installerNsh.indexOf("!macro customCheckAppRunning"));
  assert.match(check, /ReadRegStr \$R6 SHELL_CONTEXT "\$\{INSTALL_REGISTRY_KEY\}" ShortcutName/);
  assert.match(
    check,
    /\$\{If\} \$\{FileExists\} "\$DESKTOP\\\$R6\.lnk"\s+StrCpy \$AmbleDesktopLinkExisted "true"/,
  );
  const install = installerNsh.slice(
    installerNsh.indexOf("!macro customInstall"),
    installerNsh.indexOf("!macro customUnInstall\n"),
  );
  assert.match(
    install,
    /\$AmbleDesktopLinkExisted == "false"\s+\$\{AndIf\} \$\{FileExists\} "\$newDesktopLink"\s+Delete "\$newDesktopLink"/,
  );
  assert.match(install, /Delete "\$INSTDIR\\Uninstall \$\{AMBLE_LEGACY_PRODUCT_FILENAME\}\.exe"/);
  assert.match(install, /Delete "\$INSTDIR\\Uninstall \$\{AMBLE_PREVIOUS_PRODUCT_FILENAME\}\.exe"/);
  assert.match(installerNsh, /!define AMBLE_PREVIOUS_PRODUCT_FILENAME "Amble"/);
  assert.match(installerNsh, /!define AMBLE_LEGACY_PRODUCT_FILENAME "Amble Foundation"/);
});

test("a true uninstall removes the startup entries under every product name, not an upgrade", () => {
  const un = installerNsh.slice(installerNsh.indexOf("!macro customUnInstall\n"));
  const block = new Set(un.slice(0, un.indexOf("${IfNot} ${isUpdated}") + 1200));
  assert.match(un, /\$\{IfNot\} \$\{isUpdated\}/);
  for (const name of ["Amble", "Amble Studio", "Amble Foundation"]) {
    assert.ok(
      block.has(`CurrentVersion\\Run" "electron.app.${name}"`),
      `Run value ${name} is removed`,
    );
    assert.ok(
      block.has(`StartupApproved\\Run" "electron.app.${name}"`),
      `approval record ${name} is removed`,
    );
  }
  // Firewall rules are removed only for an all-users (elevated) uninstall.
  assert.match(
    un,
    /\$\{If\} \$installMode == "all"\s+nsExec::Exec 'netsh advfirewall firewall delete rule name=all program="\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}"'/,
  );
  assert.match(un, /delete rule name=all program="\$INSTDIR\\\$\{AMBLE_PREVIOUS_EXECUTABLE\}"/);
  assert.match(un, /delete rule name=all program="\$INSTDIR\\\$\{AMBLE_LEGACY_EXECUTABLE\}"/);
});

windowsOnly("retargets a custom shortcut in the user's own folders and keeps its arguments", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-identity-lnk-"));
  try {
    const install = path.join(root, "Programs", "Amble Foundation");
    const documents = path.join(root, "Documents");
    const custom = path.join(documents, "custom", "deeper");
    const tooDeep = path.join(documents, "a", "b", "c", "d", "e");
    for (const d of [install, custom, tooDeep]) mkdirSync(d, { recursive: true });
    const oldExe = path.join(install, "Amble Foundation.exe");
    const newExe = path.join(install, "Amble.exe");
    const result = runPowerShell(
      linkHarness(
        install,
        `
New-Link ${quote(path.join(custom, "Amble custom.lnk"))} ${quote(oldExe)} '--gate-test-arg'
New-Link ${quote(path.join(tooDeep, "Far.lnk"))} ${quote(oldExe)}
$out = & ${quote(nsis("retarget-shortcuts.ps1"))} -OldExe ${quote(oldExe)} -NewExe ${quote(newExe)} -SearchDirectory ${quote(path.join(root, "none"))} -UserDirectory ${quote(documents)} -UserDepth 4
[ordered]@{
  summary = "$out"
  custom = Read-Link ${quote(path.join(custom, "Amble custom.lnk"))}
  far = Read-Link ${quote(path.join(tooDeep, "Far.lnk"))}
} | ConvertTo-Json -Depth 4 -Compress
`,
      ),
    );
    assert.equal(result.code, 0, result.stderr || result.output);
    const state = JSON.parse(result.output);
    assert.equal(state.summary, "retargeted=1 failed=0");
    assert.equal(state.custom.Target.toLowerCase(), newExe.toLowerCase());
    assert.equal(state.custom.Arguments, "--gate-test-arg");
    assert.equal(state.far.Target.toLowerCase(), oldExe.toLowerCase(), "the search is bounded");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
