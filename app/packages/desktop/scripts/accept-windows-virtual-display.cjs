// Explicit, bounded installed lifecycle test. Never installs, elevates or grants.
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const {
  verifyLayout,
  verifyWindowsVirtualDisplayPackage,
} = require("./verify-windows-virtual-display-package.cjs");
const { hash, peMachine, machines } = require("./build-windows-virtual-display.cjs");

function verifyAcceptanceTool(snapshot, binding, packageArch) {
  if (
    !binding ||
    binding.schema !== 1 ||
    binding.stage !== "reviewed-acceptance-tool" ||
    binding.file !== "amble-display-snapshot.exe" ||
    !Object.hasOwn(machines, binding.arch) ||
    binding.arch !== packageArch ||
    !/^[a-f0-9]{64}$/.test(binding.sha256)
  )
    throw new Error("WINDOWS_VDISPLAY_ACCEPTANCE_TOOL_BINDING");
  const stat = fs.lstatSync(snapshot);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1 ||
    hash(snapshot) !== binding.sha256 ||
    peMachine(snapshot) !== machines[binding.arch]
  )
    throw new Error("WINDOWS_VDISPLAY_ACCEPTANCE_TOOL_BYTES");
  return { file: binding.file, arch: binding.arch, sha256: binding.sha256 };
}

function normalized(snapshot) {
  if (!Array.isArray(snapshot) || snapshot.length > 128)
    throw new Error("WINDOWS_VDISPLAY_SNAPSHOT");
  const keys = new Set();
  const ids = new Set();
  for (const value of snapshot) {
    if (
      !value ||
      !/^\d+\/-?\d+\/\d+$/.test(value.key) ||
      !/^\d+$/.test(value.screenId) ||
      keys.has(value.key) ||
      ids.has(value.screenId) ||
      ![value.x, value.y, value.width, value.height].every(Number.isSafeInteger) ||
      value.width <= 0 ||
      value.height <= 0
    )
      throw new Error("WINDOWS_VDISPLAY_SNAPSHOT");
    keys.add(value.key);
    ids.add(value.screenId);
  }
  return snapshot
    .map(({ key, screenId, x, y, width, height }) => ({ key, screenId, x, y, width, height }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

function createdTarget(before, during, screenId, width, height) {
  const original = normalized(before);
  const current = normalized(during);
  const added = current.filter((value) => !original.some((old) => old.key === value.key));
  const remaining = current.filter((value) => original.some((old) => old.key === value.key));
  if (
    added.length !== 1 ||
    JSON.stringify(remaining) !== JSON.stringify(original) ||
    added[0].screenId !== screenId ||
    added[0].width !== width ||
    added[0].height !== height
  )
    throw new Error("WINDOWS_VDISPLAY_IDENTITY_OR_PHYSICAL_LAYOUT");
  return added[0];
}

function firstLine(child) {
  return new Promise((resolve, reject) => {
    let text = "";
    const finish = (error, value) => {
      clearTimeout(timer);
      child.stdout.off("data", data);
      child.off("error", failed);
      child.off("exit", exited);
      if (error) reject(error);
      else resolve(value);
    };
    const failed = () => finish(new Error("WINDOWS_VDISPLAY_CHILD_FAILED"));
    const exited = () => finish(new Error("WINDOWS_VDISPLAY_CHILD_EARLY_EXIT"));
    const data = (chunk) => {
      text += chunk.toString("utf8");
      if (text.length > 128) return failed();
      if (text.includes("\n")) finish(null, text.split("\n")[0].trim());
    };
    const timer = setTimeout(failed, 10000);
    child.stdout.on("data", data);
    child.once("error", failed);
    child.once("exit", exited);
  });
}

function stop(child, crash) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      child.off("exit", exited);
      reject(new Error("WINDOWS_VDISPLAY_CHILD_EXIT_UNCONFIRMED"));
    }, 5000);
    const exited = () => {
      clearTimeout(timeout);
      resolve();
    };
    child.once("exit", exited);
    try {
      if (crash) child.kill("SIGKILL");
      else child.stdin.end();
    } catch {
      clearTimeout(timeout);
      child.off("exit", exited);
      reject(new Error("WINDOWS_VDISPLAY_CHILD_STOP_FAILED"));
    }
  });
}

async function acceptWindowsVirtualDisplay(options, operations = { execFileSync, spawn }) {
  if (options.execute !== true || process.platform !== "win32")
    throw new Error("WINDOWS_VDISPLAY_ACCEPTANCE_NOT_AUTHORIZED");
  for (const key of ["directory", "signTool", "verifier", "snapshot", "installedHelper"])
    if (!options[key] || !path.isAbsolute(options[key])) throw new Error("WINDOWS_VDISPLAY_PATH");
  // Snapshot binding is required before ANY tool can execute, including package
  // verification. Take private copies so async callbacks cannot rewrite the
  // expected identities while a controller is alive.
  options = {
    ...options,
    expected: structuredClone(options.expected),
    acceptanceTool: structuredClone(options.acceptanceTool),
  };
  const snapshotIdentity = verifyAcceptanceTool(
    options.snapshot,
    options.acceptanceTool,
    options.expected?.arch,
  );
  verifyLayout(options.directory, options.expected);
  // Never substitute a locally rebuilt controller for the reviewed installed bytes.
  if (
    hash(options.installedHelper) !== options.expected.files["amble-virtual-display.exe"] ||
    hash(options.verifier) !== options.expected.files["amble-virtual-display-setup.exe"] ||
    path.dirname(options.installedHelper).toLowerCase() !==
      path.dirname(options.verifier).toLowerCase()
  )
    throw new Error("WINDOWS_VDISPLAY_INSTALLED_HELPER_MISMATCH");
  const signToolIdentity = { sha256: hash(options.signTool) };
  const recheckInputs = () => {
    verifyAcceptanceTool(options.snapshot, options.acceptanceTool, options.expected.arch);
    verifyLayout(options.directory, options.expected);
    if (
      hash(options.installedHelper) !== options.expected.files["amble-virtual-display.exe"] ||
      hash(options.verifier) !== options.expected.files["amble-virtual-display-setup.exe"] ||
      hash(options.signTool) !== signToolIdentity.sha256
    )
      throw new Error("WINDOWS_VDISPLAY_ACCEPTANCE_INPUT_CHANGED");
  };
  const execute = (command, args, settings) => {
    recheckInputs();
    return operations.execFileSync(command, args, settings);
  };
  const signatures = verifyWindowsVirtualDisplayPackage(options, execute);
  execute(options.snapshot, ["--standard-user-check"], {
    timeout: 5000,
    stdio: "ignore",
    windowsHide: true,
  });
  execute(options.verifier, ["--verify-installed-package", options.directory], {
    timeout: 120000,
    stdio: "ignore",
    windowsHide: true,
  });
  const read = () =>
    normalized(
      JSON.parse(
        execute(options.snapshot, [], {
          encoding: "utf8",
          timeout: 5000,
          maxBuffer: 65536,
          windowsHide: true,
        }),
      ),
    );
  const baseline = read();
  if (!baseline.length) throw new Error("WINDOWS_VDISPLAY_PHYSICAL_BASELINE_REQUIRED");
  const probe = execute(options.installedHelper, ["--probe"], {
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 128,
    windowsHide: true,
  }).trim();
  if (probe !== "supported") throw new Error("WINDOWS_VDISPLAY_STANDARD_USER_ACCESS_REQUIRED");
  const attempts = [];
  for (const crash of [false, true]) {
    recheckInputs();
    const child = operations.spawn(options.installedHelper, ["1280", "720"], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    // Keep error listeners throughout teardown; do not leak an unhandled pipe error.
    child.on("error", () => {});
    child.stdin.on("error", () => {});
    let retired = false;
    try {
      const line = await firstLine(child);
      if (!/^display:\d+$/.test(line)) throw new Error("WINDOWS_VDISPLAY_CREATE_FAILED");
      const target = createdTarget(baseline, read(), line.slice(8), 1280, 720);
      await stop(child, crash);
      retired = true;
      let restored = false;
      for (let i = 0; i < 25; ++i) {
        if (JSON.stringify(read()) === JSON.stringify(baseline)) {
          restored = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      if (!restored) throw new Error("WINDOWS_VDISPLAY_CLEANUP_OR_PHYSICAL_LAYOUT");
      attempts.push({ termination: crash ? "controller-crash" : "stdin-close", target, restored });
    } finally {
      if (!retired) await stop(child, true);
    }
  }
  // Verify the installed package still matches, then check all bound inputs
  // again after the final tool exits and before returning publishable evidence.
  execute(options.verifier, ["--verify-installed-package", options.directory], {
    timeout: 120000,
    stdio: "ignore",
    windowsHide: true,
  });
  recheckInputs();
  return {
    schema: 1,
    stage: "installed-controller-lifecycle-only",
    signatures,
    baseline,
    attempts,
    acceptanceTools: {
      snapshot: snapshotIdentity,
      signTool: signToolIdentity,
      installedHelper: {
        arch: options.expected.arch,
        sha256: options.expected.files["amble-virtual-display.exe"],
      },
      verifier: {
        arch: options.expected.arch,
        sha256: options.expected.files["amble-virtual-display-setup.exe"],
      },
    },
    captureInputReconnectRevocationCompatibility: "not-tested",
    productionQualified: false,
  };
}

if (require.main === module) {
  const [
    execute,
    directory,
    expectedPath,
    signTool,
    verifier,
    snapshot,
    acceptanceToolPath,
    installedHelper,
    evidencePath,
    ...extra
  ] = process.argv.slice(2);
  if (
    execute !== "--execute" ||
    extra.length ||
    !evidencePath ||
    !path.isAbsolute(evidencePath) ||
    !acceptanceToolPath ||
    !path.isAbsolute(acceptanceToolPath)
  )
    throw new Error("WINDOWS_VDISPLAY_ARGUMENTS");
  acceptWindowsVirtualDisplay({
    execute: true,
    directory,
    expected: JSON.parse(fs.readFileSync(expectedPath, "utf8")),
    acceptanceTool: JSON.parse(fs.readFileSync(acceptanceToolPath, "utf8")),
    signTool,
    verifier,
    snapshot,
    installedHelper,
  })
    .then((result) =>
      fs.writeFileSync(evidencePath, JSON.stringify(result, null, 2) + "\n", { flag: "wx" }),
    )
    .catch(() => {
      process.stderr.write("WINDOWS_VDISPLAY_ACCEPTANCE_FAILED\n");
      process.exitCode = 1;
    });
}
module.exports = { normalized, createdTarget, verifyAcceptanceTool, acceptWindowsVirtualDisplay };
