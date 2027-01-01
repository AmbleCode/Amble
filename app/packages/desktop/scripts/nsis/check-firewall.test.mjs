import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import nodeTest from "node:test";
import { fileURLToPath } from "node:url";

// ISS-006. The script runs against stand-in firewall cmdlets, so no real rule is read.
const windowsOnly = process.platform === "win32" ? nodeTest : nodeTest.skip;
const here = path.dirname(fileURLToPath(import.meta.url));
const installerNsh = readFileSync(path.join(here, "installer.nsh"), "utf8");
const script = path.join(here, "check-firewall.ps1");
const ps = path.join(
  process.env.SystemRoot ?? "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);

function check(rules) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lyre-fw-"));
  const file = path.join(dir, "harness.ps1");
  writeFileSync(
    file,
    `\uFEFF$ErrorActionPreference = 'Stop'
$global:rules = @'
${JSON.stringify(rules)}
'@ | ConvertFrom-Json
function Get-NetFirewallApplicationFilter { [CmdletBinding()] param([string]$Program)
  foreach ($r in @($global:rules)) { if ($r) { [pscustomobject]@{ Rule = $r } } } }
function Get-NetFirewallRule { [CmdletBinding()] param([Parameter(ValueFromPipeline = $true)]$InputObject) process { $InputObject.Rule } }
& '${script}' -Exe 'C:\\A B\\Amble.exe'
`,
  );
  try {
    const r = spawnSync(ps, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file], {
      encoding: "utf8",
      timeout: 60_000,
    });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    return r.stdout.trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const rule = (overrides = {}) => ({
  Direction: "Inbound",
  Action: "Allow",
  Enabled: "True",
  Profile: "Domain, Private",
  ...overrides,
});

windowsOnly("the rule is offered only when nothing on a private network decides already", () => {
  assert.equal(check([]), "needed=1");
  assert.equal(check([rule()]), "needed=0");
  assert.equal(check([rule({ Profile: "Any" })]), "needed=0");
  assert.equal(check([rule({ Action: "Block" })]), "needed=0");
});

windowsOnly("public-only, disabled and outbound rules do not count", () => {
  assert.equal(
    check([
      rule({ Action: "Block", Profile: "Public" }),
      rule({ Enabled: "False" }),
      rule({ Direction: "Outbound" }),
    ]),
    "needed=1",
  );
});

const macro = (name) => {
  const start = installerNsh.search(new RegExp(`^!macro ${name}\\b`, "m"));
  return installerNsh.slice(start, installerNsh.indexOf("!macroend", start));
};

nodeTest("install only ever adds the rule, and elevates netsh rather than a script", () => {
  assert.match(macro("customInstall"), /!insertmacro lyreAddFirewallRule/);
  const add = macro("lyreAddFirewallRule");
  assert.doesNotMatch(add, /delete|Remove-NetFirewallRule/);
  assert.match(add, /\$\{ElseIfNot\} \$\{Silent\}\s+\$\{AndIfNot\} \$\{isUpdated\}/);
  assert.equal(installerNsh.split('ExecShellWait "runas" "$SYSDIR\\netsh.exe"').length - 1, 2);
  assert.doesNotMatch(installerNsh, /ExecShellWait "runas" "\$PowerShellPath"/);
  assert.match(installerNsh, /dir=in action=allow program=.* profile=private,domain/);
  assert.doesNotMatch(installerNsh, /localport|program=any|remoteip/i);
});

nodeTest("a true uninstall deletes the installer's rule", () => {
  const un = macro("customUnInstall");
  const guard = un.indexOf("${IfNot} ${isUpdated}");
  const remove = un.indexOf('delete rule name="${LYRE_FIREWALL_RULE}"');
  assert.ok(guard >= 0 && remove > guard, "removal is inside the not-an-upgrade branch");
});
