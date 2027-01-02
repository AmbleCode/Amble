import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import nodeTest from "node:test";
import { fileURLToPath } from "node:url";

// These NSIS fixtures execute Windows PowerShell and retain their native runner.
const test = process.platform === "win32" ? nodeTest : nodeTest.skip;

const script = fileURLToPath(new URL("./upgrade-preflight.ps1", import.meta.url));
const ps = path.join(
  process.env.SystemRoot ?? "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);

function psLiteral(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

// The 8.3 spelling Windows gives an existing directory, or null when the volume has none.
// A process launched through that spelling reports its image path in the same spelling.
function shortSpelling(directory) {
  const probe = spawnSync(
    ps,
    [
      "-NoProfile",
      "-Command",
      `[Console]::OutputEncoding=[Text.Encoding]::UTF8;(New-Object -ComObject Scripting.FileSystemObject).GetFolder(${psLiteral(
        directory,
      )}).ShortPath`,
    ],
    { encoding: "utf8" },
  );
  const short = probe.stdout.trim();
  return short.includes("~") ? short : null;
}

const shortNames =
  process.platform === "win32" &&
  (() => {
    const probe = mkdtempSync(path.join(os.tmpdir(), "lyre-short-name-probe-"));
    try {
      return shortSpelling(probe) !== null;
    } finally {
      rmSync(probe, { recursive: true, force: true });
    }
  })();
const needsShortNames = { skip: !shortNames && "this volume does not create 8.3 names" };

const byteOrderMark = String.fromCharCode(0xfeff);

function previousDirectory(install, short) {
  return short ? shortSpelling(install) : install;
}

function installerFixture(install, installer) {
  if (!installer) return { controller: "", callerArgs: "" };
  const suppliedDirectory = installer.short ? shortSpelling(install) : install;
  return {
    controller: `[pscustomobject]@{Path=${psLiteral(
      path.join(suppliedDirectory, installer.name),
    )};ProcessId=500001;ParentProcessId=0},[pscustomobject]@{Path='C:\\Windows\\powershell.exe';ProcessId=$PID;ParentProcessId=${
      installer.parent ?? 500001
    }}`,
    callerArgs: ` -InstallerProcessId 500001 -InstallerPath ${psLiteral(
      path.join(suppliedDirectory, installer.suppliedName ?? installer.name),
    )}`,
  };
}

// How long inspect may wait, and mock lines that leave only the installer listed
// after the given number of process reads.
function exitWait({ ms = 0, polls = null } = {}, controller) {
  const mock =
    polls === null
      ? ""
      : `$script:polls++\n  if ($script:polls -gt ${polls}) { return @(${controller}) }\n  `;
  return { ms, mock };
}

function readIfExists(file) {
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

// Windows close when asked; the processes outlive them for this many process reads.
function closedRead(exitPolls, afterCloseValues, processValues) {
  if (exitPolls === null) return `return @(${afterCloseValues})`;
  return `if ($script:closedReads++ -ge ${exitPolls}) { return @(${afterCloseValues}) }\n    return @(${processValues})`;
}

function closeRequest(closeWindows, closeMarker) {
  if (!closeWindows) return "$null = $ProcessId";
  return `Set-Content -LiteralPath ${psLiteral(closeMarker)} -Value closed`;
}

function cliStopTimeout(cliHang) {
  return cliHang ? 1000 : 20000;
}

function runFixture({
  processes,
  action = "inspect",
  lockPid = null,
  disappearAfterStop = false,
  closeWindows = true,
  exitPolls = null,
  exitTimeoutMs = 3000,
  cliExit = 0,
  cliHang = false,
  missingCli = false,
  installer = null,
  wait,
  layout,
}) {
  const { installName, shortPrevious, lockHome } = {
    installName: "old Lyre",
    shortPrevious: false,
    lockHome: ".amble",
    ...layout,
  };
  const root = mkdtempSync(path.join(os.tmpdir(), "lyre-upgrade-preflight-"));
  const install = path.join(root, installName);
  const chosen = path.join(root, "new Lyre");
  const userHome = path.join(root, "user");
  const marker = path.join(root, "stopped.txt");
  const childStarted = path.join(root, "child-started.txt");
  const closeMarker = path.join(root, "closed.txt");
  const delayedStop = path.join(root, "delayed-stop.ps1");
  const harness = path.join(root, "harness.ps1");
  mkdirSync(path.join(install, "resources", "bin"), { recursive: true });
  mkdirSync(path.join(userHome, ".amble"), { recursive: true });
  mkdirSync(path.join(userHome, lockHome), { recursive: true });
  if (lockPid !== null) {
    writeFileSync(
      path.join(userHome, lockHome, "lyre.pid"),
      JSON.stringify({ pid: lockPid, desktopManaged: true }),
    );
  }
  if (!missingCli) {
    if (cliHang) {
      writeFileSync(
        delayedStop,
        `Set-Content -LiteralPath ${psLiteral(
          childStarted,
        )} -Value started\nStart-Sleep -Seconds 4\nSet-Content -LiteralPath ${psLiteral(
          marker,
        )} -Value stopped\n`,
      );
    }
    writeFileSync(
      path.join(install, "resources", "bin", "paseo.cmd"),
      `@echo off\r\n${
        cliHang
          ? `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${delayedStop}"\r\n`
          : ""
      }echo {"status":"fixture"}\r\n${
        cliExit === 0 && !cliHang ? `echo stopped>"${marker}"\r\n` : ""
      }exit /b ${cliExit}\r\n`,
    );
  }
  const processValue = ({
    suffix = "",
    pid = 91,
    name = "Lyre Foundation.exe",
    command = "node-entrypoint-runner.js supervisor-entrypoint.js",
  }) =>
    `[pscustomobject]@{Path=${psLiteral(
      path.join(install + suffix, name),
    )};ProcessId=${pid};Name=${psLiteral(name)};CommandLine=${psLiteral(command)}}`;
  const { controller, callerArgs } = installerFixture(install, installer);
  const processValues = [controller, ...processes.map(processValue)].filter(Boolean).join(",");
  const afterCloseValues = [
    controller,
    ...processes.filter(({ gui = false }) => !gui).map(processValue),
  ]
    .filter(Boolean)
    .join(",");
  const guiPids = processes
    .filter(({ gui = false }) => gui)
    .map(({ pid = 91 }) => pid)
    .join(",");
  const reportPath = path.join(root, "report", "update-blocked.log");
  const waiting = exitWait(wait, controller);
  const mock = `$script:polls = 0\n$script:closedReads = 0\nfunction Get-CimInstance {\n  ${waiting.mock}if (${
    disappearAfterStop ? "Test-Path -LiteralPath " + psLiteral(marker) : "$false"
  }) { return @(${controller}) }\n  if (Test-Path -LiteralPath ${psLiteral(
    closeMarker,
  )}) {\n    ${closedRead(exitPolls, afterCloseValues, processValues)}\n  }\n  return @(${processValues})\n}\nfunction Test-DesktopWindows { param([int]$ProcessId)\n return @(${guiPids}) -contains $ProcessId\n}\nfunction Test-OpenDesktopWindows { param([int]$ProcessId)\n if (Test-Path -LiteralPath ${psLiteral(
    closeMarker,
  )}) { return $false }\n return @(${guiPids}) -contains $ProcessId\n}\nfunction Request-DesktopWindowClose { param([int]$ProcessId)\n ${closeRequest(closeWindows, closeMarker)}\n return ${closeWindows ? 1 : 0}\n}\n`;
  writeFileSync(
    harness,
    // Windows PowerShell reads a BOM-less script as ANSI, which corrupts non-ASCII paths.
    `${byteOrderMark}$ErrorActionPreference = 'Stop'\n${mock}& ${psLiteral(script)} -InstallDir ${psLiteral(
      chosen,
    )} -PreviousInstallDir ${psLiteral(
      previousDirectory(install, shortPrevious),
    )} -Action ${action} -WindowCloseTimeoutMs 700 -CliStopTimeoutMs ${cliStopTimeout(cliHang)} -ProcessExitTimeoutMs ${exitTimeoutMs} -ExitWaitMs ${waiting.ms} -BlockedReportPath ${psLiteral(
      reportPath,
    )}${callerArgs}\nexit $LASTEXITCODE\n`,
  );
  try {
    const result = spawnSync(ps, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", harness], {
      encoding: "utf8",
      env: { ...process.env, USERPROFILE: userHome },
      timeout: 20_000,
    });
    assert.ifError(result.error);
    if (cliHang) {
      // A child of the fake CLI writes its marker after four seconds unless the
      // installer canceled the exact wrapper and CLI process tree.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5500);
    }
    return {
      code: result.status,
      output: result.stdout.trim(),
      stopped: existsSync(marker),
      childStarted: existsSync(childStarted),
      closed: existsSync(closeMarker),
      report: readIfExists(reportPath),
    };
  } finally {
    assert.equal(path.resolve(path.dirname(root)), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^lyre-upgrade-preflight-/);
    rmSync(root, { recursive: true, force: true });
  }
}

test("checks the registered old install, not only the selected new directory", () => {
  const result = runFixture({ processes: [{}] });
  assert.equal(result.code, 2, result.output);
  assert.match(result.output, /Amble is running/);
});

for (const name of ["Lyre-Foundation-Setup-0.1.5-x64.exe", "Uninstall Lyre Studio.exe"]) {
  test(`does not mistake its requesting ${name} process for the running app`, () => {
    const result = runFixture({ processes: [], installer: { name } });
    assert.equal(result.code, 0, result.output);
  });
}

// A user name longer than eight characters gives the installer and uninstaller an
// 8.3 TEMP path, while the process list reports the same file in long form.
for (const installName of ["old Lyre", "Lyre Üser 日本"]) {
  test(
    `accepts the 8.3 spelling of its own installer path (${installName})`,
    needsShortNames,
    () => {
      const result = runFixture({
        processes: [],
        layout: { installName },
        installer: { name: "Lyre Setup.exe", short: true },
      });
      assert.equal(result.code, 0, result.output);
    },
  );

  test(
    `still finds Lyre under an 8.3 spelling of the install directory (${installName})`,
    needsShortNames,
    () => {
      const result = runFixture({ processes: [{}], layout: { installName, shortPrevious: true } });
      assert.equal(result.code, 2, result.output);
      assert.match(result.output, /Amble is running/);
    },
  );
}

test("an 8.3 installer spelling of a different file is still rejected", needsShortNames, () => {
  const result = runFixture({
    processes: [],
    installer: { name: "setup.exe", suppliedName: "other.exe", short: true },
  });
  assert.equal(result.code, 2, result.output);
});

test("an installer exemption never hides a different process with the same filename", () => {
  const name = "Uninstall Lyre Studio.exe";
  const result = runFixture({ processes: [{ name, pid: 502 }], installer: { name } });
  assert.equal(result.code, 2, result.output);
  assert.match(result.output, /Amble is running/);
});

test("rejects a claimed installer PID that is not an ancestor of the check", () => {
  const result = runFixture({ processes: [], installer: { name: "setup.exe", parent: 502 } });
  assert.equal(result.code, 2, result.output);
});

test("rejects a claimed installer path that does not match its executable", () => {
  const result = runFixture({
    processes: [],
    installer: { name: "setup.exe", suppliedName: "other.exe" },
  });
  assert.equal(result.code, 2, result.output);
});

test("closes the desktop and matching host while its own installer remains alive", () => {
  const result = runFixture({
    processes: [{ pid: 101, gui: true, command: "desktop" }, {}],
    action: "stop",
    lockPid: 91,
    disappearAfterStop: true,
    installer: { name: "setup.exe" },
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.closed, true);
  assert.equal(result.stopped, true);
});

test("waits for the quitting app to exit before judging the installation busy", () => {
  const result = runFixture({
    processes: [{ pid: 101, gui: true, command: "desktop" }],
    wait: { ms: 10_000, polls: 2 },
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.closed, false, "waiting must not close anything");
  assert.equal(result.report, null);
});

// The fixtures allow 700 ms for a window to close; six reads take at least three seconds.
test("keeps waiting for a quitting app after its windows have closed", () => {
  const result = runFixture({
    processes: [{ pid: 101, gui: true, name: "Amble.exe", command: '"Amble.exe"' }],
    action: "stop",
    exitPolls: 6,
    exitTimeoutMs: 20_000,
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.closed, true);
});

test("gives up on an app that never exits after closing its windows, without killing it", () => {
  const result = runFixture({
    processes: [{ pid: 101, gui: true, name: "Amble.exe", command: '"Amble.exe"' }, {}],
    action: "stop",
    lockPid: 91,
    exitPolls: 1000,
  });
  assert.equal(result.code, 2);
  assert.equal(result.output, "WINDOW_CLOSE_TIMEOUT");
  assert.equal(result.stopped, false);
});

test("records what kept a silent update from installing, without command lines", () => {
  const result = runFixture({
    processes: [{ pid: 101, name: "Amble.exe", command: "--token secret-value" }],
    wait: { ms: 600 },
  });
  assert.equal(result.code, 2, result.output);
  assert.equal(result.stopped, false);
  assert.match(result.report, /Amble\.exe \(101\)/);
  assert.doesNotMatch(result.report, /secret-value/);
});

test("does not match a sibling directory with the same prefix", () => {
  const result = runFixture({ processes: [{ suffix: " Extra" }] });
  assert.equal(result.code, 0);
});

test("stops only the matching managed supervisor through its bundled CLI", () => {
  const result = runFixture({
    processes: [{}],
    action: "stop",
    lockPid: 91,
    disappearAfterStop: true,
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.stopped, true, result.output);
});

test("stops the host of a data home that an upgrade kept under the earlier name", () => {
  const result = runFixture({
    processes: [{}],
    action: "stop",
    lockPid: 91,
    layout: { lockHome: ".lyre-foundation" },
    disappearAfterStop: true,
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.stopped, true, result.output);
});

test("closes an active desktop and then stops its matching host", () => {
  const result = runFixture({
    processes: [
      { pid: 101, gui: true, command: '"Lyre Foundation.exe" --open-project "C:\\workspace"' },
      {
        pid: 102,
        command:
          '"Lyre Foundation.exe" "resources\\app.asar\\node_modules\\@getpaseo\\server\\dist\\server\\terminal\\terminal-worker-process.js"',
      },
      {},
    ],
    action: "stop",
    lockPid: 91,
    disappearAfterStop: true,
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.closed, true);
  assert.equal(result.stopped, true);
});

test("closes a running Amble.exe desktop and stops its host (current executable name)", () => {
  const result = runFixture({
    processes: [
      {
        pid: 101,
        gui: true,
        name: "Amble.exe",
        command: '"Amble.exe" --open-project "C:workspace"',
      },
      { name: "Amble.exe" },
    ],
    action: "stop",
    lockPid: 91,
    disappearAfterStop: true,
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.closed, true);
  assert.equal(result.stopped, true);
});

test("closes a running Lyre.exe desktop and stops its host (previous executable name)", () => {
  const result = runFixture({
    processes: [
      {
        pid: 101,
        gui: true,
        name: "Lyre.exe",
        command: '"Lyre.exe" --open-project "C:\\workspace"',
      },
      { name: "Lyre.exe" },
    ],
    action: "stop",
    lockPid: 91,
    disappearAfterStop: true,
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.closed, true);
  assert.equal(result.stopped, true);
});

test("a desktop window of either executable name must close before the host is stopped", () => {
  for (const name of ["Amble.exe", "Lyre.exe", "Lyre Foundation.exe"]) {
    const result = runFixture({
      processes: [{ pid: 101, gui: true, name, command: `"${name}"` }, { name }],
      action: "stop",
      lockPid: 91,
      closeWindows: false,
    });
    assert.equal(result.code, 2, `${name}: ${result.output}`);
    assert.equal(result.output, "WINDOW_CLOSE_TIMEOUT");
    assert.equal(result.stopped, false);
  }
});

test("a headless terminal worker does not block host shutdown as a desktop window", () => {
  const result = runFixture({
    processes: [
      {
        pid: 102,
        command:
          '"Lyre Foundation.exe" "resources\\app.asar\\node_modules\\@getpaseo\\server\\dist\\server\\terminal\\terminal-worker-process.js"',
      },
      {},
    ],
    action: "stop",
    lockPid: 91,
    disappearAfterStop: true,
  });
  assert.equal(result.code, 0, result.output);
  assert.equal(result.closed, false);
  assert.equal(result.stopped, true);
});

test("does not stop the host if desktop windows refuse to close", () => {
  const result = runFixture({
    processes: [{ pid: 101, gui: true, command: '"Lyre Foundation.exe"' }, {}],
    action: "stop",
    lockPid: 91,
    closeWindows: false,
  });
  assert.equal(result.code, 2);
  assert.equal(result.output, "WINDOW_CLOSE_TIMEOUT");
  assert.equal(result.stopped, false);
});

test("reports a failed CLI stop without leaking its output or extracting files", () => {
  const result = runFixture({ processes: [{}], action: "stop", lockPid: 91, cliExit: 9 });
  assert.equal(result.code, 2);
  assert.equal(result.output, "HOST_STOP_FAILED");
  assert.equal(result.stopped, false);
});

test("bounds a hung CLI stop and keeps the installation in place", () => {
  const result = runFixture({ processes: [{}], action: "stop", lockPid: 91, cliHang: true });
  assert.equal(result.code, 2);
  assert.equal(result.output, "HOST_STOP_TIMEOUT");
  assert.equal(result.childStarted, true);
  assert.equal(result.stopped, false);
});

test("reports when the old installation has no bundled CLI", () => {
  const result = runFixture({ processes: [{}], action: "stop", lockPid: 91, missingCli: true });
  assert.equal(result.code, 2);
  assert.equal(result.output, "HOST_CLI_MISSING");
});

test("does not stop a daemon whose lock belongs to another process", () => {
  const result = runFixture({ processes: [{}], action: "stop", lockPid: 92 });
  assert.equal(result.code, 2);
  assert.equal(result.output, "PROCESS_STILL_RUNNING");
  assert.equal(result.stopped, false);
});

test("does not infer a custom daemon home or stop an unregistered supervisor", () => {
  const result = runFixture({ processes: [{}], action: "stop" });
  assert.equal(result.code, 2);
  assert.equal(result.output, "PROCESS_STILL_RUNNING");
  assert.equal(result.stopped, false);
});

// No mocks: compiles the Windows window declarations the installer uses.
test("compiles its window checks and passes an installation nothing runs from", () => {
  const install = mkdtempSync(path.join(os.tmpdir(), "lyre-upgrade-preflight-empty-"));
  try {
    const result = spawnSync(
      ps,
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-InstallDir", install].concat([
        "-Action",
        "stop",
      ]),
      { encoding: "utf8", timeout: 20_000 },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    rmSync(install, { recursive: true, force: true });
  }
});
