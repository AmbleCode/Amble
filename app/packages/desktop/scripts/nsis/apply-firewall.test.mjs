import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import nodeTest from "node:test";
import { fileURLToPath } from "node:url";

// ISS-006. The script runs against stand-in firewall cmdlets, so no real rule is touched.
const windowsOnly = process.platform === "win32" ? nodeTest : nodeTest.skip;
const here = path.dirname(fileURLToPath(import.meta.url));
const installerNsh = readFileSync(path.join(here, "installer.nsh"), "utf8");
const script = path.join(here, "apply-firewall.ps1");
const ps = path.join(
  process.env.SystemRoot ?? "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);

function run({ action, exes, rules = [], elevated = true, extra = "" }) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "amble-fw-"));
  const real = path.join(dir, "Amble.exe");
  writeFileSync(real, "");
  const file = path.join(dir, "harness.ps1");
  const list = exes.map((e) => `'${e.replace("<REAL>", real)}'`).join(",");
  writeFileSync(
    file,
    `\uFEFF$ErrorActionPreference = 'Stop'
$global:created = @(); $global:removed = @()
$global:rules = @'
${JSON.stringify(rules.map((r) => ({ ...r, Program: r.Program.replace("<REAL>", real) })))}
'@ | ConvertFrom-Json
function Test-Elevated { ${elevated ? "$true" : "$false"} }
function Get-NetFirewallApplicationFilter { [CmdletBinding()] param([string]$Program)
  foreach ($r in @($global:rules)) { if ($r -and $r.Program -ieq $Program) { [pscustomobject]@{ Rule = $r } } } }
function Get-NetFirewallRule { [CmdletBinding()] param([Parameter(ValueFromPipeline = $true)]$InputObject) process { $InputObject.Rule } }
function Remove-NetFirewallRule { [CmdletBinding()] param([Parameter(ValueFromPipeline = $true)]$InputObject) process { $global:removed += $InputObject.DisplayName + '|' + $InputObject.Program } }
function New-NetFirewallRule { param($DisplayName, $Direction, $Action, $Program, $Profile, $Protocol)
  $global:created += [pscustomobject]@{ DisplayName = $DisplayName; Direction = $Direction; Action = $Action; Program = $Program; Profile = ($Profile -join ','); Protocol = $Protocol } }
$out = & '${script}' -Action ${action} -Exe ${list} ${extra}
[pscustomobject]@{ output = "$out"; created = @($global:created); removed = @($global:removed) } | ConvertTo-Json -Depth 4 -Compress
`,
  );
  try {
    const r = spawnSync(ps, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file], {
      encoding: "utf8",
      timeout: 60_000,
    });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    return { ...JSON.parse(r.stdout.trim()), real };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const rule = (overrides = {}) => ({
  DisplayName: "Amble",
  Program: "<REAL>",
  Direction: "Inbound",
  Action: "Allow",
  ...overrides,
});

windowsOnly("Add creates one program-scoped inbound allow for Private and Domain only", () => {
  const s = run({
    action: "Add",
    exes: ["<REAL>", "C:\\L\\Amble.exe", "C:\\L\\Amble Foundation.exe"],
  });
  assert.equal(s.output, "removed=0 created=1");
  assert.deepEqual(s.created, [
    {
      DisplayName: "Amble",
      Direction: "Inbound",
      Action: "Allow",
      Program: s.real,
      Profile: "Private,Domain",
      Protocol: "Any",
    },
  ]);
});

windowsOnly("Add is idempotent: it deletes its own stale rule first, never another name", () => {
  const s = run({
    action: "Add",
    exes: ["<REAL>"],
    rules: [rule(), rule({ DisplayName: "Electron" }), rule({ DisplayName: "amble.exe" })],
  });
  assert.equal(s.output, "removed=1 created=1");
  assert.equal(s.removed.length, 1);
  assert.match(s.removed[0], /^Amble\|/);
});

windowsOnly("Add also replaces this script's own rule from before the Amble rename", () => {
  // The rule was named "Amble" for the earlier executables; an upgrade must leave one rule.
  const s = run({
    action: "Add",
    exes: ["<REAL>"],
    rules: [rule({ DisplayName: "Amble" }), rule({ DisplayName: "Electron" })],
  });
  assert.equal(s.output, "removed=1 created=1");
  assert.match(s.removed[0], /^Amble\|/);
  assert.equal(s.created[0].DisplayName, "Amble");
});

windowsOnly("Remove deletes only the named rule for the given programs", () => {
  const s = run({
    action: "Remove",
    exes: ["<REAL>"],
    rules: [rule(), rule({ DisplayName: "Other" })],
  });
  assert.equal(s.output, "removed=1 created=0");
  assert.equal(s.created.length, 0);
});

windowsOnly("without elevation nothing is created or removed", () => {
  const s = run({ action: "Add", exes: ["<REAL>"], rules: [rule()], elevated: false });
  assert.equal(s.output, "skipped=not-elevated");
  assert.equal(s.created.length + s.removed.length, 0);
});

windowsOnly("Check reads without elevation and counts only the named rule", () => {
  const s = run({
    action: "Check",
    exes: ["<REAL>"],
    rules: [rule(), rule({ DisplayName: "Electron" })],
    elevated: false,
  });
  assert.equal(s.output, "present=1");
  assert.equal(run({ action: "Check", exes: ["<REAL>"], elevated: false }).output, "present=0");
});

nodeTest("the installer applies the rule on install and removes it on a true uninstall", () => {
  assert.match(installerNsh, /AMBLE_APPLY_FIREWALL "\$\{__FILEDIR__\}\\apply-firewall\.ps1"/);
  const install = installerNsh.slice(installerNsh.indexOf("!macro customInstall"));
  assert.match(install.slice(0, 400), /!insertmacro ambleApplyFirewall Add/);
  const un = installerNsh.slice(installerNsh.indexOf("!macro customUnInstall"));
  const guard = un.indexOf("${IfNot} ${isUpdated}");
  const remove = un.indexOf("!insertmacro ambleApplyFirewall Remove");
  assert.ok(guard >= 0 && remove > guard, "removal is inside the not-an-upgrade branch");
  // Both executable names, never a port-wide or any-program rule.
  const macro = installerNsh.slice(
    installerNsh.indexOf("!macro ambleApplyFirewall"),
    installerNsh.indexOf("!macro customInstall"),
  );
  assert.match(
    macro,
    /\$\{APP_EXECUTABLE_FILENAME\}.*\$\{AMBLE_PREVIOUS_EXECUTABLE\}.*\$\{AMBLE_LEGACY_EXECUTABLE\}/,
  );
  // A per-user install adds no rule and raises no UAC prompt of its own: Windows shows its own
  // firewall prompt at first launch. Only the per-user uninstall elevates, and only when it is
  // interactive and not an auto-update.
  const removeOnly = macro.indexOf('!if "${ACTION}" == "Remove"');
  const elevate = macro.indexOf('ExecShellWait "runas"');
  assert.ok(removeOnly >= 0 && elevate > removeOnly, "elevation is inside the Remove-only branch");
  assert.match(macro, /\$\{ElseIfNot\} \$\{Silent\}\s+\$\{AndIfNot\} \$\{isUpdated\}/);
  assert.doesNotMatch(macro, /ACTION\}" == "Add"/);
  assert.equal(macro.split('ExecShellWait "runas"').length - 1, 1);
  assert.doesNotMatch(macro, /localport|program=any|remoteip/i);
});
