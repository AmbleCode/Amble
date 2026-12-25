const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function safePath(value) {
  const absolute = path.resolve(value);
  if (/[\r\n"%&|<>^!]/.test(absolute)) throw new Error("OWNER_DESKTOP_UNSAFE_BUILD_PATH");
  return absolute;
}
/** Compile only. This never signs, elevates, installs or starts the service. */
function buildWindowsOwnerDesktop(arch, output, options = {}) {
  if (!["x64", "arm64"].includes(arch)) throw new Error("OWNER_DESKTOP_ARCH_UNSUPPORTED");
  const vcvars = safePath(
    options.vcvars ||
      process.env.AMBLE_OWNER_DESKTOP_VCVARS ||
      "C:\\Program Files\\Microsoft Visual Studio\\18\\Community\\VC\\Auxiliary\\Build\\vcvarsall.bat",
  );
  const source = safePath(
    path.resolve(
      __dirname,
      "../src/features/remote-desktop/stream-relay/windows-secure-desktop/service.cpp",
    ),
  );
  fs.mkdirSync(output, { recursive: true });
  const working = safePath(fs.mkdtempSync(path.join(path.resolve(output), ".build-")));
  const exe = path.join(working, "amble-owner-desktop.exe");
  const batch = path.join(working, "compile.cmd");
  fs.writeFileSync(
    batch,
    [
      "@echo off",
      `call "${vcvars}" ${arch === "arm64" ? "amd64_arm64" : "amd64"} >nul`,
      "if errorlevel 1 exit /b 1",
      `cl /nologo /W4 /WX /O2 /EHsc /std:c++17 /DUNICODE /D_UNICODE /D_WIN32_WINNT=0x0A00 /Fe"${exe}" /Fo"${path.join(working, "service.obj")}" "${source}"`,
      "",
    ].join("\r\n"),
  );
  (options.run || execFileSync)("cmd.exe", ["/d", "/c", batch], { cwd: working, stdio: "inherit" });
  const bytes = fs.readFileSync(exe);
  const pe = bytes.length >= 64 ? bytes.readUInt32LE(60) : 0;
  if (
    bytes.length < pe + 24 ||
    bytes.readUInt16LE(0) !== 0x5a4d ||
    bytes.readUInt32LE(pe) !== 0x4550 ||
    bytes.readUInt16LE(pe + 4) !== (arch === "x64" ? 0x8664 : 0xaa64)
  )
    throw new Error("OWNER_DESKTOP_BUILD_INVALID");
  const destination = path.join(output, "amble-owner-desktop.exe");
  fs.copyFileSync(exe, destination);
  return destination;
}
module.exports = { buildWindowsOwnerDesktop, safePath };

function checkWindowsOwnerDesktopPolicy(output) {
  const vcvars = safePath(
    process.env.AMBLE_OWNER_DESKTOP_VCVARS ||
      "C:\\Program Files\\Microsoft Visual Studio\\18\\Community\\VC\\Auxiliary\\Build\\vcvarsall.bat",
  );
  fs.mkdirSync(output, { recursive: true });
  const working = safePath(fs.mkdtempSync(path.join(path.resolve(output), ".policy-")));
  const source = safePath(
    path.resolve(
      __dirname,
      "../src/features/remote-desktop/stream-relay/windows-secure-desktop/policy.test.cpp",
    ),
  );
  const exe = path.join(working, "policy-test.exe");
  const runtime = safePath(
    path.resolve(__dirname, "../../../node_modules/electron/dist/electron.exe"),
  );
  const batch = path.join(working, "check.cmd");
  fs.writeFileSync(
    batch,
    [
      "@echo off",
      `call "${vcvars}" amd64 >nul`,
      "if errorlevel 1 exit /b 1",
      `cl /nologo /W4 /WX /O2 /EHsc /std:c++17 /Fe"${exe}" /Fo"${path.join(working, "policy.obj")}" "${source}"`,
      "if errorlevel 1 exit /b 1",
      `"${exe}" "${runtime}"`,
      "",
    ].join("\r\n"),
  );
  execFileSync("cmd.exe", ["/d", "/c", batch], { cwd: working, stdio: "inherit" });
}
module.exports.checkWindowsOwnerDesktopPolicy = checkWindowsOwnerDesktopPolicy;
