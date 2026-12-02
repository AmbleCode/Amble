const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { peMachine, hash, machines, decodeInf } = require("./build-windows-virtual-display.cjs");

const payloadFiles = [
  "AmbleVirtualIdd.inf",
  "AmbleVirtualIdd.dll",
  "AmbleVirtualIdd.cat",
  "amble-virtual-display.exe",
  "amble-virtual-display-setup.exe",
  "driver-LICENSE.txt",
  "Chromium-LICENSE.txt",
  "superfasthash-BSD-3-Clause.txt",
];

function verifyInfIdentity(directory, expected) {
  const inf = decodeInf(fs.readFileSync(path.join(directory, "AmbleVirtualIdd.inf")));
  const arch = expected.arch === "x64" ? "amd64" : "arm64";
  if (
    !inf.includes(`NT${arch}.10.0...22000`) ||
    !new RegExp(
      `^DriverVer=\\d{2}/\\d{2}/\\d{4},${expected.version.replaceAll(".", "\\.")}\\s*$`,
      "m",
    ).test(inf) ||
    !/^CatalogFile=AmbleVirtualIdd\.cat\s*$/im.test(inf) ||
    !inf.includes("Root\\AmbleVirtualIdd") ||
    !inf.includes('HKR,,Security,,"D:P(A;;GA;;;BA)(A;;GA;;;SY)(A;;GA;;;UD)"')
  )
    throw new Error("WINDOWS_VDISPLAY_PACKAGE_IDENTITY");
}

function verifyLayout(directory, expected) {
  if (
    expected.schema !== 1 ||
    expected.stage !== "reviewed-production-package" ||
    !Object.hasOwn(machines, expected.arch) ||
    !/^\d+\.\d+\.\d+\.\d+$/.test(expected.version)
  )
    throw new Error("WINDOWS_VDISPLAY_EXPECTED_MANIFEST");
  if (
    fs.lstatSync(directory).isSymbolicLink() ||
    JSON.stringify(fs.readdirSync(directory).sort()) !== JSON.stringify([...payloadFiles].sort()) ||
    JSON.stringify(Object.keys(expected.files).sort()) !== JSON.stringify([...payloadFiles].sort())
  )
    throw new Error("WINDOWS_VDISPLAY_PACKAGE_LAYOUT");
  for (const name of payloadFiles) {
    const file = path.join(directory, name);
    const stat = fs.lstatSync(file);
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.nlink !== 1 ||
      !/^[a-f0-9]{64}$/.test(expected.files[name]) ||
      hash(file) !== expected.files[name]
    )
      throw new Error("WINDOWS_VDISPLAY_PACKAGE_BYTES");
  }
  for (const name of [
    "AmbleVirtualIdd.dll",
    "amble-virtual-display.exe",
    "amble-virtual-display-setup.exe",
  ])
    if (peMachine(path.join(directory, name)) !== machines[expected.arch])
      throw new Error("WINDOWS_VDISPLAY_WRONG_MACHINE");
  verifyInfIdentity(directory, expected);
}

function verifyWindowsVirtualDisplayPackage(
  { directory, expected, signTool, verifier },
  run = execFileSync,
) {
  if (process.platform !== "win32") throw new Error("WINDOWS_VDISPLAY_VERIFY_HOST");
  for (const value of [directory, signTool, verifier])
    if (!value || !path.isAbsolute(value)) throw new Error("WINDOWS_VDISPLAY_PATH");
  expected = JSON.parse(JSON.stringify(expected));
  const toolIdentity = (file) => {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
      throw new Error("WINDOWS_VDISPLAY_VERIFICATION_TOOL");
    return { path: file, sha256: hash(file) };
  };
  verifyLayout(directory, expected);
  const verifierIdentity = toolIdentity(verifier);
  if (
    verifierIdentity.sha256 !== expected.files["amble-virtual-display-setup.exe"] ||
    peMachine(verifier) !== machines[expected.arch]
  )
    throw new Error("WINDOWS_VDISPLAY_VERIFIER_BINDING");
  verifierIdentity.arch = expected.arch;
  const signToolIdentity = toolIdentity(signTool);
  const recheck = () => {
    verifyLayout(directory, expected);
    if (
      toolIdentity(verifier).sha256 !== verifierIdentity.sha256 ||
      peMachine(verifier) !== machines[expected.arch] ||
      toolIdentity(signTool).sha256 !== signToolIdentity.sha256
    )
      throw new Error("WINDOWS_VDISPLAY_VERIFICATION_TOOL_CHANGED");
  };
  const invoke = (command, args) => {
    recheck();
    return run(command, args, { stdio: "ignore", windowsHide: true, timeout: 120000 });
  };
  const cat = path.join(directory, "AmbleVirtualIdd.cat");
  invoke(signTool, ["verify", "/pa", "/all", cat]);
  for (const member of ["AmbleVirtualIdd.inf", "AmbleVirtualIdd.dll"])
    invoke(signTool, ["verify", "/pa", "/c", cat, path.join(directory, member)]);
  for (const executable of ["amble-virtual-display.exe", "amble-virtual-display-setup.exe"])
    invoke(signTool, ["verify", "/pa", "/all", path.join(directory, executable)]);
  // Required native check: hardware publisher + WHQL EKU + Microsoft root
  // policy and exact catalog membership. /pa alone is never qualification.
  invoke(verifier, ["--verify-package", directory]);
  recheck(); // Detect changes during the tool round trips before publishing evidence.
  return {
    schema: 1,
    stage: "package-signatures-only",
    arch: expected.arch,
    version: expected.version,
    files: expected.files,
    verificationTools: { verifier: verifierIdentity, signTool: signToolIdentity },
    productionQualified: false,
    installedAcceptance: false,
  };
}

if (require.main === module) {
  const [directory, expectedPath, signTool, verifier, evidencePath, ...extra] =
    process.argv.slice(2);
  if (extra.length || !evidencePath || !path.isAbsolute(evidencePath))
    throw new Error("WINDOWS_VDISPLAY_ARGUMENTS");
  const expected = JSON.parse(fs.readFileSync(expectedPath, "utf8"));
  const result = verifyWindowsVirtualDisplayPackage({ directory, expected, signTool, verifier });
  fs.writeFileSync(evidencePath, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
}
module.exports = { verifyLayout, verifyWindowsVirtualDisplayPackage, payloadFiles };
