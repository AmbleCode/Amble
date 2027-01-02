const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const NATIVE = path.resolve(__dirname, "../src/features/remote-desktop/elevated-input/native");
const SERVICE_SOURCES = [
  "service.cpp",
  "crypto.cpp",
  "session.cpp",
  "input_event.cpp",
  "screen_capture.cpp",
  "relay.cpp",
];
const TEST_SOURCES = ["test.cpp", "crypto.cpp", "session.cpp", "input_event.cpp"];
const DEFAULT_VCVARS =
  "C:\\Program Files\\Microsoft Visual Studio\\18\\Community\\VC\\Auxiliary\\Build\\vcvarsall.bat";

function safePath(value) {
  const absolute = path.resolve(value);
  if (/[\r\n"%&|<>^!]/.test(absolute)) throw new Error("ELEVATED_INPUT_UNSAFE_BUILD_PATH");
  return absolute;
}

function compileScript(arch, sources, exe, working, extra) {
  // The release workflow names the x64 script it selected; vcvarsall sits beside it.
  const selected = process.env.LYRE_VDD_VCVARS;
  const vcvars = safePath(
    process.env.AMBLE_ELEVATED_INPUT_VCVARS ||
      (selected ? path.join(path.dirname(selected), "vcvarsall.bat") : DEFAULT_VCVARS),
  );
  if (!fs.existsSync(vcvars)) throw new Error("ELEVATED_INPUT_VCVARS_MISSING");
  const files = sources.map((name) => `"${safePath(path.join(NATIVE, name))}"`).join(" ");
  return [
    "@echo off",
    `call "${vcvars}" ${arch === "arm64" ? "amd64_arm64" : "amd64"} >nul`,
    "if errorlevel 1 exit /b 1",
    `cl /nologo /W4 /WX /O2 /EHsc /std:c++17 /GS /guard:cf /DUNICODE /D_UNICODE /D_WIN32_WINNT=0x0A00 /Fe"${exe}" /Fo"${working}\\\\" ${files} ${extra} /link /DYNAMICBASE /NXCOMPAT /guard:cf`,
    "if errorlevel 1 exit /b 1",
    "",
  ].join("\r\n");
}

function checkPe(file, arch) {
  const bytes = fs.readFileSync(file);
  const pe = bytes.length >= 64 ? bytes.readUInt32LE(60) : 0;
  if (
    bytes.length < pe + 24 ||
    bytes.readUInt16LE(0) !== 0x5a4d ||
    bytes.readUInt32LE(pe) !== 0x4550 ||
    bytes.readUInt16LE(pe + 4) !== (arch === "x64" ? 0x8664 : 0xaa64)
  )
    throw new Error("ELEVATED_INPUT_BUILD_INVALID");
}

/** Compile only. This never signs, elevates, installs or starts the service. */
function buildWindowsElevatedInput(arch, output, options = {}) {
  if (!["x64", "arm64"].includes(arch)) throw new Error("ELEVATED_INPUT_ARCH_UNSUPPORTED");
  fs.mkdirSync(output, { recursive: true });
  const working = safePath(fs.mkdtempSync(path.join(path.resolve(output), ".build-")));
  const exe = path.join(working, "amble-elevated-input.exe");
  const batch = path.join(working, "compile.cmd");
  fs.writeFileSync(
    batch,
    compileScript(
      arch,
      SERVICE_SOURCES,
      exe,
      working,
      "advapi32.lib wtsapi32.lib userenv.lib user32.lib",
    ),
  );
  (options.run || execFileSync)("cmd.exe", ["/d", "/c", batch], { cwd: working, stdio: "inherit" });
  checkPe(exe, arch);
  const destination = path.join(output, "amble-elevated-input.exe");
  fs.copyFileSync(exe, destination);
  return destination;
}

/**
 * Compiles and runs the native tests (fixed vectors from the TypeScript reference, then
 * handshake and parser negatives). It never touches the installed service, its key, its
 * grant list or its pipe, and needs no administrator rights.
 */
function testWindowsElevatedInput(output) {
  fs.mkdirSync(output, { recursive: true });
  const working = safePath(fs.mkdtempSync(path.join(path.resolve(output), ".test-")));
  const exe = path.join(working, "elevated-input-test.exe");
  const batch = path.join(working, "test.cmd");
  fs.writeFileSync(
    batch,
    compileScript("x64", TEST_SOURCES, exe, working, "") + `"${exe}"\r\nexit /b %errorlevel%\r\n`,
  );
  execFileSync("cmd.exe", ["/d", "/c", batch], { cwd: working, stdio: "inherit" });
  return exe;
}

module.exports = { buildWindowsElevatedInput, testWindowsElevatedInput, safePath };

if (require.main === module) {
  const mode = process.argv[2];
  const output = path.resolve(
    process.argv[3] || path.join(__dirname, "../../../../LyreEngineering/artifacts/elevated-input"),
  );
  if (mode === "build") console.log(buildWindowsElevatedInput(process.argv[4] || "x64", output));
  else if (mode === "test") testWindowsElevatedInput(output);
  else {
    console.error("usage: build-windows-elevated-input.cjs build|test <output-dir> [x64|arm64]");
    process.exit(2);
  }
}
