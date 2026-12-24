const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");

const PINS = Object.freeze({
  "MttVDD.inf": "550d211fe481e74dfe3f9d724ed78be48b3a9113405965d683d9373e8d672f5d",
  "MttVDD.dll": "c9ca837f57a98fbd43bc416a7f535a95843626e7759eaf85cf0cd7ce334dbb05",
  "mttvdd.cat": "08a0093fc9b2e32b287a6f8a77ca4de0a31830d29fc33d2b13a918dc859468f6",
});
const SOURCE = path.resolve(
  __dirname,
  "../src/features/remote-desktop/stream-relay/virtual-display",
);
const INPUTS = [
  "windows-vdd-helper.cpp",
  "windows-vdd-policy.h",
  "windows-vdd-service.h",
  "windows-vdd-service-policy.h",
  "windows-package-trust.h",
  "custom-size-policy.h",
  "windows-vdd-custom-resolution.h",
  "VirtualDrivers-LICENSE.txt",
  "Chromium-LICENSE.txt",
  "SuperFastHash-LICENSE.txt",
];
function hash(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
function peX64(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.length < 64 || bytes.readUInt16LE(0) !== 0x5a4d) return false;
  const offset = bytes.readUInt32LE(60);
  return (
    offset >= 64 &&
    offset + 24 <= bytes.length &&
    bytes.readUInt32LE(offset) === 0x4550 &&
    bytes.readUInt16LE(offset + 4) === 0x8664
  );
}
function verifyPackage(directory) {
  for (const [name, expected] of Object.entries(PINS)) {
    const file = path.join(directory, name);
    const info = fs.lstatSync(file);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || hash(file) !== expected)
      throw new Error(`VDD_REVIEWED_BYTES_REQUIRED: ${name}`);
  }
  if (!peX64(path.join(directory, "MttVDD.dll"))) throw new Error("VDD_X64_REQUIRED");
}
function safeBatchPath(file) {
  const absolute = path.resolve(file);
  if (/[\r\n"%&|<>^!]/.test(absolute)) throw new Error("VDD_UNSAFE_TOOL_PATH");
  return absolute;
}
/** No downloads, signing, installation, configuration edits or driver builds. */
function buildWindowsVdd(arch, output, options = {}) {
  fs.mkdirSync(output, { recursive: true });
  if (arch !== "x64") {
    if (fs.existsSync(path.join(output, "amble-vdd.exe"))) throw new Error("VDD_STALE_ARCH_OUTPUT");
    fs.writeFileSync(
      path.join(output, "vdd-build.json"),
      JSON.stringify({ arch, unsupported: true, productionQualified: false }),
    );
    return null;
  }
  const directory = options.packageRoot || process.env.AMBLE_VDD_PACKAGE_ROOT;
  if (!directory)
    throw new Error(
      "Set AMBLE_VDD_PACKAGE_ROOT to the reviewed 25.7.23 SignedDrivers/x86/VDD directory.",
    );
  verifyPackage(directory);
  const vcvars = safeBatchPath(
    options.vcvars ||
      process.env.AMBLE_VDD_VCVARS ||
      "C:\\Program Files\\Microsoft Visual Studio\\18\\Community\\VC\\Auxiliary\\Build\\vcvars64.bat",
  );
  if (!fs.statSync(vcvars).isFile()) throw new Error("VDD_MSVC_X64_REQUIRED");
  const sourceHashes = Object.fromEntries(
    INPUTS.map((name) => [name, hash(path.join(SOURCE, name))]),
  );
  const vcvarsHash = hash(vcvars);
  // A failed attempt can leave an owned compile directory behind. It contains
  // absolute local paths, so it must never survive into packaging.
  for (const name of fs.readdirSync(path.resolve(output))) {
    if (name.startsWith(".build-"))
      fs.rmSync(path.join(path.resolve(output), name), { recursive: true, force: true });
  }
  // Compile in a fresh owned directory: a tool that exits without an output
  // cannot accidentally accept an earlier helper from this destination.
  const destination = safeBatchPath(fs.mkdtempSync(path.join(path.resolve(output), ".build-")));
  const cpp = safeBatchPath(path.join(SOURCE, "windows-vdd-helper.cpp"));
  const exe = path.join(destination, "amble-vdd.exe");
  const batch = path.join(destination, "compile-vdd.cmd");
  fs.writeFileSync(
    batch,
    [
      "@echo off",
      `call "${vcvars}" >nul`,
      "if errorlevel 1 exit /b 1",
      `where cl > "${path.join(destination, "compiler-path.txt")}"`,
      `where link > "${path.join(destination, "linker-path.txt")}"`,
      `cl /nologo /std:c++17 /W4 /WX /O2 /EHsc /DUNICODE /D_UNICODE /D_WIN32_WINNT=0x0A00 /Fe"${exe}" /Fo"${path.join(destination, "vdd.obj")}" "${cpp}"`,
      "",
    ].join("\r\n"),
  );
  (options.run || execFileSync)("cmd.exe", ["/d", "/c", batch], { stdio: "inherit" });
  if (!peX64(exe)) throw new Error("VDD_HELPER_X64_REQUIRED");
  const tools = Object.fromEntries(
    ["compiler", "linker"].map((name) => {
      const file = fs
        .readFileSync(path.join(destination, `${name}-path.txt`), "utf8")
        .trim()
        .split(/\r?\n/)[0];
      return [name, { path: file, sha256: hash(file) }];
    }),
  );
  verifyPackage(directory);
  if (
    hash(vcvars) !== vcvarsHash ||
    INPUTS.some((name) => hash(path.join(SOURCE, name)) !== sourceHashes[name])
  )
    throw new Error("VDD_BUILD_INPUT_DRIFT");
  fs.mkdirSync(path.join(output, "driver"), { recursive: true });
  for (const name of Object.keys(PINS))
    fs.copyFileSync(path.join(directory, name), path.join(output, "driver", name));
  verifyPackage(path.join(output, "driver"));
  for (const name of [
    "VirtualDrivers-LICENSE.txt",
    "Chromium-LICENSE.txt",
    "SuperFastHash-LICENSE.txt",
  ])
    fs.copyFileSync(path.join(SOURCE, name), path.join(output, name));
  const helperSha256 = hash(exe);
  const publishedHelper = path.join(output, "amble-vdd.exe");
  fs.copyFileSync(exe, publishedHelper);
  if (
    hash(publishedHelper) !== helperSha256 ||
    Object.values(tools).some((tool) => hash(tool.path) !== tool.sha256) ||
    ["VirtualDrivers-LICENSE.txt", "Chromium-LICENSE.txt", "SuperFastHash-LICENSE.txt"].some(
      (name) => hash(path.join(output, name)) !== sourceHashes[name],
    )
  )
    throw new Error("VDD_BUILD_OUTPUT_DRIFT");
  const receipt = {
    version: "25.7.23",
    arch,
    sourceHashes,
    vcvarsHash,
    tools,
    packageHashes: PINS,
    helperSha256,
    productionQualified: false,
  };
  fs.writeFileSync(path.join(output, "vdd-build.json"), `${JSON.stringify(receipt, null, 2)}\n`);
  fs.rmSync(destination, { recursive: true, force: true });
  return publishedHelper;
}
module.exports = { PINS, peX64, verifyPackage, safeBatchPath, buildWindowsVdd };
if (require.main === module) {
  const [arch, output, packageRoot, vcvars] = process.argv.slice(2);
  if (!arch || !output)
    throw new Error(
      "Usage: node build-windows-vdd.cjs <arch> <output> [package-root] [vcvars64.bat]",
    );
  buildWindowsVdd(arch, output, { packageRoot, vcvars });
}
