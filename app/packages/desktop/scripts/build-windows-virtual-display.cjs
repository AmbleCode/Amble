// Explicit offline preparation, never an install/sign/qualification operation.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const source = path.resolve(
  __dirname,
  "../src/features/remote-desktop/stream-relay/virtual-display",
);
const machines = { x64: 0x8664, arm64: 0xaa64 };

function validateInputs(options) {
  if (!Object.hasOwn(machines, options.arch)) throw new Error("WINDOWS_VDISPLAY_ARCH");
  if (
    !/^\d+\.\d+\.\d+\.\d+$/.test(options.version) ||
    options.version.split(".").some((part) => Number(part) > 65535)
  )
    throw new Error("WINDOWS_VDISPLAY_VERSION");
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(options.date)) throw new Error("WINDOWS_VDISPLAY_DATE");
  const [month, day, year] = options.date.split("/").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    throw new Error("WINDOWS_VDISPLAY_DATE");
  if (!/^10\.0\.\d+\.0$/.test(options.sdk)) throw new Error("WINDOWS_VDISPLAY_SDK");
  for (const key of ["output", "msbuild", "wdkTools", "compiler"])
    if (!options[key] || !path.isAbsolute(options[key])) throw new Error("WINDOWS_VDISPLAY_PATH");
  return options;
}

// The retained WDK INF and emitted package INF use BOM-tagged UTF-16LE.
// Never guess an encoding or replace malformed code units silently.
function decodeInf(bytes) {
  if (
    !Buffer.isBuffer(bytes) ||
    bytes.length < 2 ||
    bytes.length % 2 !== 0 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xfe
  )
    throw new Error("WINDOWS_VDISPLAY_INF_ENCODING");
  let text;
  try {
    text = new TextDecoder("utf-16le", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("WINDOWS_VDISPLAY_INF_ENCODING");
  }
  if (text.includes("\0") || text.includes("\ufeff"))
    throw new Error("WINDOWS_VDISPLAY_INF_ENCODING");
  return text;
}

function encodeInf(text) {
  const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
  if (decodeInf(bytes) !== text) throw new Error("WINDOWS_VDISPLAY_INF_ENCODING");
  return bytes;
}

function stampInf(template, options) {
  validateInputs(options);
  // Match only directive bytes: CRLF must remain outside the replacement.
  const driverVersions = template.match(/^DriverVer=[^\r\n]*/gm) ?? [];
  if (
    driverVersions.length !== 1 ||
    !template.includes("NT$ARCH$") ||
    !template.includes("$UMDFVERSION$")
  )
    throw new Error("WINDOWS_VDISPLAY_INF_TEMPLATE");
  return template
    .replace(/^DriverVer=[^\r\n]*/m, `DriverVer=${options.date},${options.version}`)
    .replaceAll("$ARCH$", options.arch === "x64" ? "amd64" : "arm64")
    .replaceAll("$UMDFVERSION$", "2.25.0");
}

function peMachine(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.length < 64 || bytes.readUInt16LE(0) !== 0x5a4d) throw new Error("WINDOWS_VDISPLAY_PE");
  const offset = bytes.readUInt32LE(60);
  if (offset + 6 > bytes.length || bytes.readUInt32LE(offset) !== 0x4550)
    throw new Error("WINDOWS_VDISPLAY_PE");
  return bytes.readUInt16LE(offset + 4);
}

function hash(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function recheckBuildInputs({
  inputs,
  infName,
  stage,
  files,
  toolPaths,
  tools,
  scriptHash,
  flags,
  flagsHash,
  noticeSource,
  noticeStage,
  noticeHash,
  payload,
}) {
  for (const [name, digest] of Object.entries(inputs))
    if (
      hash(path.join(source, name)) !== digest ||
      (name !== infName && hash(path.join(stage, name)) !== digest)
    )
      throw new Error("WINDOWS_VDISPLAY_SOURCE_CHANGED");
  if (
    files["driver-LICENSE.txt"] !== inputs["windows-driver-source/LICENSE"] ||
    files["Chromium-LICENSE.txt"] !== inputs["Chromium-LICENSE.txt"]
  )
    throw new Error("WINDOWS_VDISPLAY_NOTICE_CHANGED");
  for (const file of toolPaths)
    if (hash(file) !== tools[path.basename(file)]) throw new Error("WINDOWS_VDISPLAY_TOOL_CHANGED");
  if (
    hash(__filename) !== scriptHash ||
    hash(flags) !== flagsHash ||
    hash(noticeSource) !== noticeHash ||
    hash(noticeStage) !== noticeHash ||
    hash(path.join(payload, "superfasthash-BSD-3-Clause.txt")) !== noticeHash
  )
    throw new Error("WINDOWS_VDISPLAY_PREPARATION_CHANGED");
}

function buildWindowsVirtualDisplay(options, run = execFileSync) {
  validateInputs(options);
  if (process.platform !== "win32") throw new Error("WINDOWS_VDISPLAY_BUILD_HOST");
  // A fresh caller-owned directory avoids overwriting candidates or tracked runtime.
  if (fs.existsSync(options.output)) throw new Error("WINDOWS_VDISPLAY_OUTPUT_EXISTS");
  fs.mkdirSync(options.output); // Exclusive creation; parent must already exist.
  const projectSource = path.join(source, "windows-driver-source/RustDeskIddDriver");
  const stage = path.join(options.output, "source");
  const project = path.join(stage, "windows-driver-source/RustDeskIddDriver");
  const binary = path.join(options.output, "bin");
  const intermediate = path.join(options.output, "obj");
  const payload = path.join(options.output, "package");
  for (const directory of [project, binary, intermediate, payload])
    fs.mkdirSync(directory, { recursive: true });
  const inputs = {};
  const stageFile = (name, destination = path.join(stage, name)) => {
    const file = path.join(source, name);
    const before = hash(file);
    fs.copyFileSync(file, destination);
    if (hash(destination) !== before || hash(file) !== before)
      throw new Error("WINDOWS_VDISPLAY_SOURCE_CHANGED");
    inputs[name] = before;
  };
  for (const name of fs.readdirSync(projectSource).sort()) {
    const file = path.join(projectSource, name);
    if (!fs.statSync(file).isFile()) throw new Error("WINDOWS_VDISPLAY_SOURCE_SHAPE");
    stageFile(`windows-driver-source/RustDeskIddDriver/${name}`);
  }
  stageFile("windows-driver-source/README.md");
  stageFile("windows-driver-source/LICENSE");
  stageFile("Chromium-LICENSE.txt");
  for (const name of [
    "windows-helper.cpp",
    "windows-owner-access.cpp",
    "windows-package-trust.h",
    "windows-acceptance-snapshot.cpp",
  ]) {
    stageFile(name);
  }
  const noticeSource = path.resolve(
    __dirname,
    "../../../../legal/licenses/superfasthash-BSD-3-Clause.txt",
  );
  const noticeStage = path.join(stage, "superfasthash-BSD-3-Clause.txt");
  const noticeHash = hash(noticeSource);
  fs.copyFileSync(noticeSource, noticeStage);
  if (hash(noticeStage) !== noticeHash || hash(noticeSource) !== noticeHash)
    throw new Error("WINDOWS_VDISPLAY_NOTICE_CHANGED");
  const toolPaths = [
    options.msbuild,
    options.compiler,
    path.join(options.wdkTools, "infverif.exe"),
    path.join(options.wdkTools, "Inf2Cat.exe"),
  ];
  const tools = Object.fromEntries(toolPaths.map((file) => [path.basename(file), hash(file)]));
  const scriptHash = hash(__filename);
  const infName = "windows-driver-source/RustDeskIddDriver/RustDeskIddDriver.inf";
  const infTemplate = decodeInf(fs.readFileSync(path.join(stage, infName)));
  // Build the driver project directly: the retained upstream solution also
  // references an app project which is intentionally absent from Amble's fork.
  const flags = path.join(options.output, "repro.props");
  fs.writeFileSync(
    flags,
    '<Project xmlns="http://schemas.microsoft.com/developer/msbuild/2003"><ItemDefinitionGroup><ClCompile><LanguageStandard>stdcpp17</LanguageStandard><AdditionalOptions>/Brepro %(AdditionalOptions)</AdditionalOptions></ClCompile><Link><AdditionalOptions>/Brepro %(AdditionalOptions)</AdditionalOptions></Link></ItemDefinitionGroup></Project>',
  );
  const flagsHash = hash(flags);
  const commands = [];
  const invoke = (command, args, cwd = options.output) => {
    commands.push({
      tool: path.basename(command),
      args: args.map((arg) => arg.replaceAll(options.output, "<output>")),
    });
    return run(command, args, { cwd, stdio: "inherit", windowsHide: true, timeout: 600000 });
  };
  invoke(options.msbuild, [
    path.join(project, "RustDeskIddDriver.vcxproj"),
    "/t:Build",
    "/m:1",
    "/p:Configuration=Release",
    `/p:Platform=${options.arch === "x64" ? "x64" : "ARM64"}`,
    `/p:WindowsTargetPlatformVersion=${options.sdk}`,
    `/p:OutDir=${binary}\\`,
    `/p:IntDir=${intermediate}\\`,
    `/p:ForceImportBeforeCppTargets=${flags}`,
    "/p:SignMode=Off",
    "/p:RunInf2Cat=false",
    "/p:Inf2CatUseLocalTime=false",
  ]);
  fs.copyFileSync(
    path.join(binary, "AmbleVirtualIdd.dll"),
    path.join(payload, "AmbleVirtualIdd.dll"),
  );
  // WDK may stamp its working INF; package from the bound pre-tool template.
  fs.writeFileSync(
    path.join(payload, "AmbleVirtualIdd.inf"),
    encodeInf(stampInf(infTemplate, options)),
  );
  for (const [input, output] of [
    ["windows-helper.cpp", "amble-virtual-display.exe"],
    ["windows-owner-access.cpp", "amble-virtual-display-setup.exe"],
  ]) {
    invoke(options.compiler, [
      "/nologo",
      "/O2",
      "/W4",
      "/WX",
      "/EHsc",
      "/std:c++17",
      "/Brepro",
      "/DUNICODE",
      "/D_UNICODE",
      "/D_WIN32_WINNT=0x0A00",
      path.join(options.output, "source", input),
      `/Fo${path.join(intermediate, input + ".obj")}`,
      `/Fe${path.join(payload, output)}`,
      "/link",
      "/Brepro",
      "uuid.lib",
    ]);
  }
  invoke(options.compiler, [
    "/nologo",
    "/O2",
    "/W4",
    "/WX",
    "/EHsc",
    "/std:c++17",
    "/Brepro",
    "/DUNICODE",
    "/D_UNICODE",
    "/D_WIN32_WINNT=0x0A00",
    path.join(options.output, "source/windows-acceptance-snapshot.cpp"),
    `/Fo${path.join(intermediate, "snapshot.obj")}`,
    `/Fe${path.join(binary, "amble-display-snapshot.exe")}`,
    "/link",
    "/Brepro",
  ]);
  for (const name of [
    "AmbleVirtualIdd.dll",
    "amble-virtual-display.exe",
    "amble-virtual-display-setup.exe",
  ])
    if (peMachine(path.join(payload, name)) !== machines[options.arch])
      throw new Error("WINDOWS_VDISPLAY_WRONG_MACHINE");
  const snapshot = path.join(binary, "amble-display-snapshot.exe");
  if (peMachine(snapshot) !== machines[options.arch])
    throw new Error("WINDOWS_VDISPLAY_WRONG_MACHINE");
  const inf = path.join(payload, "AmbleVirtualIdd.inf");
  invoke(path.join(options.wdkTools, "infverif.exe"), ["/w", inf]);
  invoke(path.join(options.wdkTools, "infverif.exe"), ["/u", inf]);
  const os =
    options.arch === "x64"
      ? "10_CO_X64,10_NI_X64,10_GE_X64"
      : "10_CO_ARM64,10_NI_ARM64,10_GE_ARM64";
  invoke(path.join(options.wdkTools, "Inf2Cat.exe"), [`/driver:${payload}`, `/os:${os}`]);
  fs.copyFileSync(
    path.join(stage, "windows-driver-source/LICENSE"),
    path.join(payload, "driver-LICENSE.txt"),
  );
  fs.copyFileSync(
    path.join(stage, "Chromium-LICENSE.txt"),
    path.join(payload, "Chromium-LICENSE.txt"),
  );
  fs.copyFileSync(noticeStage, path.join(payload, "superfasthash-BSD-3-Clause.txt"));
  const files = Object.fromEntries(
    fs
      .readdirSync(payload)
      .sort()
      .map((name) => [name, hash(path.join(payload, name))]),
  );
  recheckBuildInputs({
    inputs,
    infName,
    stage,
    files,
    toolPaths,
    tools,
    scriptHash,
    flags,
    flagsHash,
    noticeSource,
    noticeStage,
    noticeHash,
    payload,
  });
  const manifest = {
    schema: 1,
    stage: "unsigned-source-build",
    arch: options.arch,
    version: options.version,
    date: options.date,
    sdk: options.sdk,
    inputs,
    tools,
    files,
    notices: { "legal/licenses/superfasthash-BSD-3-Clause.txt": noticeHash },
    preparation: {
      scriptSha256: scriptHash,
      reproPropsSha256: flagsHash,
      wdkWorkingInfSha256: hash(path.join(stage, infName)),
      commands,
    },
    acceptanceArtifacts: { "amble-display-snapshot.exe": hash(snapshot) },
  };
  fs.writeFileSync(
    path.join(options.output, "unsigned-manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    { flag: "wx" },
  );
  return manifest;
}

if (require.main === module) {
  const [arch, output, version, date, sdk, msbuild, wdkTools, compiler, ...extra] =
    process.argv.slice(2);
  if (extra.length) throw new Error("WINDOWS_VDISPLAY_ARGUMENTS");
  buildWindowsVirtualDisplay({ arch, output, version, date, sdk, msbuild, wdkTools, compiler });
}
module.exports = {
  buildWindowsVirtualDisplay,
  validateInputs,
  stampInf,
  decodeInf,
  encodeInf,
  peMachine,
  hash,
  machines,
};
