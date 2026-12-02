const { execFileSync } = require("node:child_process");
const { mkdirSync, statSync, unlinkSync } = require("node:fs");
const path = require("node:path");

/** Compile Amble's own Quartz helper on the macOS build host; no runtime install. */
function buildNativeDesktopInput(arch, outputDirectory) {
  if (!["arm64", "x64", "universal"].includes(arch))
    throw new Error("Unsupported macOS desktop input architecture.");
  const root = path.resolve(__dirname, "..");
  const source = path.join(
    root,
    "src",
    "features",
    "remote-desktop",
    "stream-relay",
    "input-macos.swift",
  );
  // Packaging uses generated dist output; direct development callers keep their runtime path.
  const directory =
    outputDirectory || path.join(root, "toolchain", "native-desktop-input", "runtime");
  const output = path.join(directory, "amble-input");
  mkdirSync(directory, { recursive: true });
  const compile = (targetArch, destination) =>
    execFileSync(
      "xcrun",
      [
        "swiftc",
        "-O",
        "-target",
        `${targetArch === "x64" ? "x86_64" : "arm64"}-apple-macos13.0`,
        source,
        "-o",
        destination,
      ],
      { stdio: "inherit" },
    );
  if (arch === "universal") {
    const arm64 = `${output}-arm64`;
    const x64 = `${output}-x64`;
    try {
      compile("arm64", arm64);
      compile("x64", x64);
      execFileSync("xcrun", ["lipo", "-create", arm64, x64, "-output", output], {
        stdio: "inherit",
      });
    } finally {
      for (const file of [arm64, x64]) {
        try {
          unlinkSync(file);
        } catch {}
      }
    }
  } else compile(arch, output);
  if (!statSync(output).isFile() || statSync(output).size < 1024)
    throw new Error("Native desktop input helper was not built.");
  return output;
}

module.exports = { buildNativeDesktopInput };
