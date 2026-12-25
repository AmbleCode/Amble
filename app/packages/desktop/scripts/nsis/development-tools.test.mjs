import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import nodeTest from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "development-tools.ps1");
const ps = path.join(
  process.env.SystemRoot ?? "C:\\Windows",
  "System32/WindowsPowerShell/v1.0/powershell.exe",
);
const literal = (value) => `'${value.replaceAll("'", "''")}'`;
const test = process.platform === "win32" ? nodeTest : nodeTest.skip;

// Production policy functions, with discovery/execution injected locally into a
// new PowerShell process. No real package installation, download or system edit.
function runFixture(body, setup = () => {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-tool-setup-"));
  try {
    setup(root);
    const harness = path.join(root, "fixture.ps1");
    writeFileSync(harness, `. ${literal(script)}\n$fixtureRoot=${literal(root)}\n${body}\n`);
    const result = spawnSync(ps, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", harness], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 15_000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(result.stderr, "");
    return result.stdout.trim();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function policy({ tool = "node", before = "missing", after = "ready", code = 0, winget = true }) {
  return runFixture(`
$script:checks=0
function Get-AmbleToolState {
  $script:checks++
  if ($script:checks -eq 1) { return '${before}' }
  return '${after}'
}
function Get-AmbleWinget { return ${winget ? "'verified-winget.exe'" : "$null"} }
function Invoke-AmbleWinget($Executable, $PackageId) {
  if ($Executable -ne 'verified-winget.exe') { throw 'wrong executable' }
  $script:package=$PackageId
  return ${code}
}
$result=@(Install-AmbleDevelopmentTool '${tool}')
[pscustomobject]@{result=$result;package=$script:package;checks=$script:checks} | ConvertTo-Json -Compress
`);
}

test("existing tools skip package manager discovery and execution", () => {
  for (const tool of ["node", "git"]) {
    const result = JSON.parse(policy({ tool, before: "ready", winget: false }));
    assert.deepEqual(result.result, ["TOOL_SETUP_ALREADY_AVAILABLE", 0]);
    assert.equal(result.package, null);
    assert.equal(result.checks, 1);
  }
});

test("existing incomplete Node installation is preserved for explicit repair", () => {
  const result = JSON.parse(policy({ before: "incomplete" }));
  assert.deepEqual(result.result, ["TOOL_SETUP_EXISTING_INCOMPLETE", 13]);
  assert.equal(result.package, null);
});

test("missing or untrusted WinGet causes recovery without running another installer", () => {
  const result = JSON.parse(policy({ winget: false }));
  assert.deepEqual(result.result, ["TOOL_SETUP_WINGET_UNAVAILABLE", 10]);
  assert.equal(result.package, null);
});

test("each selected tool uses its fixed package and checks availability afterward", () => {
  for (const [tool, packageId] of [
    ["node", "OpenJS.NodeJS.LTS"],
    ["git", "Git.Git"],
  ]) {
    const result = JSON.parse(policy({ tool }));
    assert.deepEqual(result.result, ["TOOL_SETUP_AVAILABLE", 0]);
    assert.equal(result.package, packageId);
    assert.equal(result.checks, 2);
  }
});

test("a successful package command alone is not successful tool setup", () => {
  const result = JSON.parse(policy({ after: "missing" }));
  assert.deepEqual(result.result, ["TOOL_SETUP_NOT_DETECTED", 12]);
});

test("package failure, cancellation and restart remain distinct from available", () => {
  for (const code of [1, 1223, -1978335189]) {
    const result = JSON.parse(policy({ code }));
    assert.deepEqual(result.result, ["TOOL_SETUP_INSTALL_FAILED", 11]);
    assert.equal(result.checks, 1);
  }
  for (const code of [3010, 1641]) {
    const result = JSON.parse(policy({ code }));
    assert.deepEqual(result.result, ["TOOL_SETUP_RESTART_REQUIRED", 14]);
  }
});

test("unexpected failures disclose only a fixed diagnostic", () => {
  const result = runFixture(`
function Get-AmbleToolState { throw 'private-path-and-secret' }
Install-AmbleDevelopmentTool node
`);
  assert.equal(result, "TOOL_SETUP_FAILED\r\n11");
});

test("tool detection checks files in new machine/user PATH without executing them", () => {
  const result = runFixture(`
$env:PATH=$fixtureRoot
$env:ProgramW6432=''
$env:ProgramFiles=''
Set-Item 'Env:ProgramFiles(x86)' ''
function Get-ItemProperty {}
# The other tools on this machine must not satisfy this isolated file probe.
function Test-Path($LiteralPath, $PathType) {
  if (-not $LiteralPath.StartsWith($fixtureRoot)) { return $false }
  return [System.IO.File]::Exists($LiteralPath)
}
$states=@()
$states+=Get-AmbleToolState node
[System.IO.File]::WriteAllText((Join-Path $fixtureRoot 'node.exe'), 'never execute')
$states+=Get-AmbleToolState node
[System.IO.File]::WriteAllText((Join-Path $fixtureRoot 'npm.cmd'), 'never execute')
$states+=Get-AmbleToolState node
$states+=Get-AmbleToolState git
[System.IO.Directory]::CreateDirectory((Join-Path $fixtureRoot 'cmd')) | Out-Null
[System.IO.File]::WriteAllText((Join-Path $fixtureRoot 'cmd\\git.exe'), 'never execute')
$states+=Get-AmbleToolState git
$states | ConvertTo-Json -Compress
`);
  assert.deepEqual(JSON.parse(result), ["missing", "incomplete", "ready", "missing", "ready"]);
});

test("WinGet discovery rejects wrong publishers, untrusted packages and invalid signatures", () => {
  for (const [publisher, kind, status, subject, expected] of [
    ["8wekyb3d8bbwe", "Store", "Valid", "CN=Microsoft Corporation, O=Microsoft Corporation", true],
    ["wrong", "Store", "Valid", "CN=Microsoft Corporation", false],
    ["8wekyb3d8bbwe", "Developer", "Valid", "CN=Microsoft Corporation", false],
    ["8wekyb3d8bbwe", "Store", "HashMismatch", "CN=Microsoft Corporation", false],
    ["8wekyb3d8bbwe", "Store", "Valid", "CN=Someone Else, O=Microsoft Corporation", false],
  ]) {
    const result = runFixture(`
[System.IO.File]::WriteAllText((Join-Path $fixtureRoot 'winget.exe'), 'fixture, never execute')
function Get-AppxPackage {
  [pscustomobject]@{Name='Microsoft.DesktopAppInstaller';PackageFullName='Microsoft.DesktopAppInstaller_1.2.3_x64__8wekyb3d8bbwe';PublisherId='${publisher}';SignatureKind='${kind}';Version='1.2.3';InstallLocation=$fixtureRoot}
}
function Get-AuthenticodeSignature {
  [pscustomobject]@{Status='${status}';SignerCertificate=[pscustomobject]@{Subject='${subject}'}}
}
[bool](Get-AmbleWinget)
`);
    assert.equal(result, String(expected ? "True" : "False"));
  }
});

test("WinGet invocation keeps exact package, machine scope, no upgrade and integrity defaults", () => {
  const result = runFixture(`
$script:calls=@()
function Capture-Winget {
  $script:calls=@($args)
  $global:LASTEXITCODE=0
}
$code=Invoke-AmbleWinget Capture-Winget OpenJS.NodeJS.LTS
[pscustomobject]@{code=$code;args=$script:calls} | ConvertTo-Json -Compress
`);
  const call = JSON.parse(result);
  assert.equal(call.code, 0);
  assert.deepEqual(call.args, [
    "install",
    "--id",
    "OpenJS.NodeJS.LTS",
    "--exact",
    "--source",
    "winget",
    "--scope",
    "machine",
    "--no-upgrade",
    "--silent",
    "--disable-interactivity",
    "--accept-source-agreements",
    "--accept-package-agreements",
  ]);
});

nodeTest(
  "NSIS requires a current interactive selection and preserves existing install owners",
  () => {
    const include = readFileSync(path.join(here, "development-tools.nsh"), "utf8");
    const installer = readFileSync(path.join(here, "installer.nsh"), "utf8");
    const gate = include.split("Function AmbleInstallDevelopmentTools")[1];
    assert.match(
      gate,
      /\$\{Silent\}[\s\S]*?\$\{isUpdated\}[\s\S]*?SelectionConfirmed != "1"[\s\S]*?Return/,
    );
    assert.match(gate, /AmbleNodeSelected == \$\{BST_CHECKED\}/);
    assert.match(gate, /AmbleGitSelected == \$\{BST_CHECKED\}/);
    assert.match(include, /NSD_GetState.*AmbleNodeCheckbox.*AmbleNodeSelected/);
    assert.match(include, /NSD_GetState.*AmbleGitCheckbox.*AmbleGitSelected/);
    assert.match(include, /NSD_OnClick.*AmbleNodeCheckbox AmbleDevelopmentToolsChanged/);
    assert.match(include, /NSD_OnClick.*AmbleGitCheckbox AmbleDevelopmentToolsChanged/);
    assert.match(
      include,
      /Function AmbleDevelopmentToolsChanged[\s\S]*?Call AmbleReadDevelopmentToolsSelection/,
    );
    assert.match(installer, /Call AmbleInstallDevelopmentTools/);
    assert.match(installer, /amble-vdd\.exe/);
    // A rename sweep once dropped the separators ($PROGRAMFILES64AmbleCode), which NSIS reads
    // as a different, nonexistent directory. Every helper path needs its backslashes.
    assert.doesNotMatch(installer, /\$PROGRAMFILES64[A-Za-z]/);
    assert.doesNotMatch(installer, /SOFTWARE[A-Za-z]/);
    assert.match(installer, /AMBLE_UPGRADE_PREFLIGHT/);
  },
);

nodeTest("optional tools, consent and links fit the Modern UI page without overlap", () => {
  const include = readFileSync(path.join(here, "development-tools.nsh"), "utf8");
  const page = include.split("Function AmbleDevelopmentToolsPage")[1].split("FunctionEnd")[0];
  // nsDialogs uses the Modern UI's 300 x 140 dialog-unit page. Dialog units
  // scale with its font/DPI; this checks geometry, not installed text rendering.
  // https://nsis.sourceforge.io/Docs/nsDialogs/Readme.html
  const size = { width: 300, height: 140 };
  const coordinate = (value, axis) =>
    value.endsWith("%") ? (Number.parseFloat(value) * axis) / 100 : Number.parseFloat(value);
  const controls = [
    ...page.matchAll(
      /\$\{NSD_Create(Label|Checkbox|Link)\} (\S+) (\S+) (\S+) (\S+) "([^"\r\n]*)"/g,
    ),
  ].map(([, kind, x, y, width, height, text]) => ({
    kind,
    text,
    x: coordinate(x, size.width),
    y: coordinate(y, size.height),
    width: coordinate(width, size.width),
    height: coordinate(height, size.height),
  }));
  assert.equal(controls.length, 9, "Every custom-page control must be accounted for");
  assert.equal(controls.filter((control) => control.kind === "Checkbox").length, 2);
  assert.equal(controls.filter((control) => control.kind === "Link").length, 3);
  for (const control of controls) {
    assert.ok(
      control.x >= 0 && control.y >= 0 && control.width > 0 && control.height > 0,
      control.text,
    );
    assert.ok(control.x + control.width <= size.width, `Horizontal clipping: ${control.text}`);
    assert.ok(control.y + control.height <= size.height, `Vertical clipping: ${control.text}`);
  }
  for (let index = 0; index < controls.length; index++) {
    for (const other of controls.slice(index + 1)) {
      const current = controls[index];
      const overlaps =
        current.x < other.x + other.width &&
        other.x < current.x + current.width &&
        current.y < other.y + other.height &&
        other.y < current.y + current.height;
      assert.equal(overlaps, false, `Overlapping controls: ${current.text} / ${other.text}`);
    }
  }
  const consent = controls.find((control) => control.text.includes("you accept its license"));
  assert.ok(consent, "Tool consent must remain visible");
  assert.ok(
    controls
      .filter((control) => control.kind === "Link")
      .every((control) => control.y >= consent.y + consent.height),
  );
});

test("unsigned WinGet needs exact registered Microsoft identity, current status and content integrity", () => {
  for (const fault of [
    "none",
    "missing",
    "publisher",
    "name",
    "fullName",
    "location",
    "developer",
    "origin",
    "status",
    "contents",
    "throw",
    "retired",
  ]) {
    const result = JSON.parse(
      runFixture(`
$script:fault='${fault}'
$script:reads=0
$script:verifications=0
[System.IO.File]::WriteAllText((Join-Path $fixtureRoot 'winget.exe'), 'fixture, never execute')
function Get-AppxPackage {
  [pscustomobject]@{Name='Microsoft.DesktopAppInstaller';PackageFullName='expected-full-name';PublisherId='8wekyb3d8bbwe';SignatureKind='Store';Version='1.2.3';InstallLocation=$fixtureRoot}
}
function Get-AuthenticodeSignature { [pscustomobject]@{Status='NotSigned';SignerCertificate=$null} }
function Get-AmbleRegisteredPackage {
  $script:reads++
  if ($script:fault -eq 'missing') { return $null }
  $id=[pscustomobject]@{Name='Microsoft.DesktopAppInstaller';PublisherId='8wekyb3d8bbwe';FullName='expected-full-name'}
  if ($script:fault -eq 'publisher') { $id.PublisherId='wrong' }
  if ($script:fault -eq 'name') { $id.Name='Other.Package' }
  if ($script:fault -eq 'fullName' -or ($script:fault -eq 'retired' -and $script:reads -gt 1)) { $id.FullName='other-full-name' }
  $status=[pscustomobject]@{}
  $status | Add-Member ScriptMethod VerifyIsOK { return $script:fault -ne 'status' }
  [pscustomobject]@{Id=$id;InstalledLocation=[pscustomobject]@{Path=$(if ($script:fault -eq 'location') { $fixtureRoot+'-other' } else { $fixtureRoot })};SignatureKind=$(if ($script:fault -eq 'origin') {'Developer'} else {'Store'});IsDevelopmentMode=($script:fault -eq 'developer');Status=$status}
}
function Test-AmblePackageContents {
  $script:verifications++
  if ($script:fault -eq 'throw') { throw 'private verification details' }
  return $script:fault -ne 'contents'
}
$resolved=Get-AmbleWinget
[pscustomobject]@{resolved=[bool]$resolved;reads=$script:reads;verifications=$script:verifications} | ConvertTo-Json -Compress
`),
    );
    assert.equal(result.resolved, fault === "none", fault);
    if (fault === "none" || fault === "retired") assert.equal(result.reads, 2, fault);
    if (
      [
        "missing",
        "publisher",
        "name",
        "fullName",
        "location",
        "developer",
        "origin",
        "status",
      ].includes(fault)
    )
      assert.equal(result.verifications, 0, fault);
  }
});

test("package integrity timeout cancels only its own operation and denies execution", () => {
  const result = JSON.parse(
    runFixture(`
$script:cancelled=$false
$script:waitMilliseconds=0
$operation=[pscustomobject]@{Status='Started'}
$operation | Add-Member ScriptMethod Cancel { $script:cancelled=$true }
$package=[pscustomobject]@{Operation=$operation}
$package | Add-Member ScriptMethod VerifyContentIntegrityAsync { return $this.Operation }
function ConvertTo-AmbleIntegrityTask {
  $task=[pscustomobject]@{}
  $task | Add-Member ScriptMethod Wait { param($milliseconds) $script:waitMilliseconds=$milliseconds; return $false }
  return $task
}
$accepted=Test-AmblePackageContents $package
[pscustomobject]@{accepted=$accepted;cancelled=$script:cancelled;waitMilliseconds=$script:waitMilliseconds} | ConvertTo-Json -Compress
`),
  );
  assert.deepEqual(result, { accepted: false, cancelled: true, waitMilliseconds: 15000 });
});
