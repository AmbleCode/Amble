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
  const dir = mkdtempSync(path.join(os.tmpdir(), "lyre-fw-"));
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
    exes: ["<REAL>", "C:\\L\\Lyre.exe", "C:\\L\\Lyre Foundation.exe"],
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

windowsOnly("Add splits the one string the installer passes for all executables", () => {
  const s = run({ action: "Add", exes: ["<REAL>|C:\\L\\Lyre.exe|C:\\L\\Lyre Foundation.exe"] });
  assert.equal(s.output, "removed=0 created=1");
  assert.equal(s.created[0].Program, s.real);
});

windowsOnly("Add is idempotent and leaves another rule's allow alone", () => {
  const s = run({
    action: "Add",
    exes: ["<REAL>"],
    rules: [rule(), rule({ DisplayName: "Electron" }), rule({ DisplayName: "Lyre" })],
  });
  assert.equal(s.output, "removed=2 created=1");
  assert.deepEqual(
    s.removed.map((entry) => entry.split("|")[0]),
    ["Amble", "Lyre"],
  );
});

windowsOnly(
  "Add removes the block rules a dismissed Windows prompt left, whatever their name",
  () => {
    const s = run({
      action: "Add",
      exes: ["<REAL>"],
      rules: [
        rule({ DisplayName: "amble.exe", Action: "Block" }),
        rule({ DisplayName: "out", Direction: "Outbound", Action: "Block" }),
        rule({ DisplayName: "other", Program: "C:\\other.exe", Action: "Block" }),
      ],
    });
    assert.equal(s.output, "removed=1 created=1");
    assert.match(s.removed[0], /^amble\.exe\|/);
  },
);

windowsOnly("Remove deletes every inbound rule for the uninstalled programs only", () => {
  const s = run({
    action: "Remove",
    exes: ["<REAL>"],
    rules: [rule(), rule({ DisplayName: "amble.exe" }), rule({ Program: "C:\\other.exe" })],
  });
  assert.equal(s.output, "removed=2 created=0");
  assert.equal(s.created.length, 0);
});

windowsOnly("without elevation nothing is created or removed", () => {
  const s = run({ action: "Add", exes: ["<REAL>"], rules: [rule()], elevated: false });
  assert.equal(s.output, "skipped=not-elevated");
  assert.equal(s.created.length + s.removed.length, 0);
});

windowsOnly("the checks ask only when something would change", () => {
  const check = (action, rules) => run({ action, exes: ["<REAL>"], rules, elevated: false }).output;
  assert.equal(check("CheckAdd", []), "needed=1");
  assert.equal(check("CheckAdd", [rule()]), "needed=0");
  assert.equal(
    check("CheckAdd", [rule(), rule({ DisplayName: "x", Action: "Block" })]),
    "needed=1",
  );
  assert.equal(check("CheckRemove", []), "needed=0");
  assert.equal(check("CheckRemove", [rule({ DisplayName: "amble.exe" })]), "needed=1");
});

nodeTest("the installer applies the rule on install and removes it on a true uninstall", () => {
  assert.match(installerNsh, /LYRE_APPLY_FIREWALL "\$\{__FILEDIR__\}\\apply-firewall\.ps1"/);
  const install = installerNsh.slice(installerNsh.indexOf("!macro customInstall"));
  assert.match(install.slice(0, 400), /!insertmacro lyreApplyFirewall Add/);
  const un = installerNsh.slice(installerNsh.indexOf("!macro customUnInstall"));
  const guard = un.indexOf("${IfNot} ${isUpdated}");
  const remove = un.indexOf("!insertmacro lyreApplyFirewall Remove");
  assert.ok(guard >= 0 && remove > guard, "removal is inside the not-an-upgrade branch");
  const macro = installerNsh.slice(
    installerNsh.indexOf("!macro lyreApplyFirewall"),
    installerNsh.indexOf("!macro customInstall"),
  );
  assert.match(
    macro,
    /\$\{APP_EXECUTABLE_FILENAME\}\|.*\$\{LYRE_PREVIOUS_EXECUTABLE\}\|.*\$\{LYRE_LEGACY_EXECUTABLE\}/,
  );
  // One elevation, never on a silent or auto-update run, and never a port or any-program rule.
  assert.match(macro, /\$\{ElseIfNot\} \$\{Silent\}\s+\$\{AndIfNot\} \$\{isUpdated\}/);
  assert.equal(macro.split('ExecShellWait "runas"').length - 1, 1);
  assert.doesNotMatch(macro, /localport|program=any|remoteip/i);
});
