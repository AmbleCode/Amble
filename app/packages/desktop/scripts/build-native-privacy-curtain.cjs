const { execFileSync } = require("node:child_process");
const { mkdirSync, statSync, unlinkSync } = require("node:fs");
const path = require("node:path");

/**
 * Compile Amble's macOS screen privacy curtain helper on the macOS build host; no runtime install.
 * The helper only hides the physical displays while a person controls this computer remotely.
 */
function buildNativePrivacyCurtain(arch, outputDirectory) {
  if (!["arm64", "x64", "universal"].includes(arch))
    throw new Error("Unsupported macOS privacy curtain architecture.");
  const root = path.resolve(__dirname, "..");
  const source = path.join(
    root,
    "src",
    "features",
    "remote-desktop",
    "stream-relay",
    "privacy-curtain-macos.swift",
  );
  // Packaging uses generated dist output; direct development callers keep their runtime path.
  const directory =
    outputDirectory || path.join(root, "toolchain", "native-privacy-curtain", "runtime");
  const output = path.join(directory, "amble-curtain");
  mkdirSync(directory, { recursive: true });
  const compile = (targetArch, destination) =>
    execFileSync(
      "xcrun",
      [
        "swiftc",
        "-O",
        "-target",
        `${targetArch === "x64" ? "x86_64" : "arm64"}-apple-macos13.0`,
        "-framework",
        "AppKit",
        "-framework",
        "Carbon",
        "-framework",
        "CoreGraphics",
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
  // Ad-hoc sign so the binary verifies before electron-builder applies the release identity.
  execFileSync("codesign", ["--force", "--sign", "-", output], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--strict", output], { stdio: "inherit" });
  if (!statSync(output).isFile() || statSync(output).size < 1024)
    throw new Error("Native privacy curtain helper was not built.");
  return output;
}

module.exports = { buildNativePrivacyCurtain };
