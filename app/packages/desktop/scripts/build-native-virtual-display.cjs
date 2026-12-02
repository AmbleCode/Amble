const { execFileSync } = require("node:child_process");
const { mkdirSync, statSync, unlinkSync } = require("node:fs");
const path = require("node:path");

/** Build the optional, directly distributed macOS virtual-screen helper. */
function buildNativeVirtualDisplay(arch, outputDirectory) {
  if (!["arm64", "x64", "universal"].includes(arch)) {
    throw new Error("Unsupported macOS virtual-screen architecture.");
  }
  const root = path.resolve(__dirname, "..");
  const source = path.join(
    root,
    "src",
    "features",
    "remote-desktop",
    "stream-relay",
    "virtual-display",
    "macos-helper.m",
  );
  // Packaging uses generated dist output; direct development callers keep their runtime path.
  const directory =
    outputDirectory || path.join(root, "toolchain", "native-virtual-display", "runtime");
  const output = path.join(directory, "amble-virtual-display");
  mkdirSync(directory, { recursive: true });
  const compile = (targetArch, destination) => {
    execFileSync(
      "xcrun",
      [
        "clang",
        "-O2",
        "-fobjc-arc",
        "-fblocks",
        "-mmacosx-version-min=13.0",
        "-target",
        `${targetArch === "x64" ? "x86_64" : "arm64"}-apple-macos13.0`,
        source,
        "-framework",
        "Foundation",
        "-framework",
        "CoreGraphics",
        "-o",
        destination,
      ],
      { stdio: "inherit" },
    );
  };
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
  // clang ad-hoc signs arm64 on Apple Silicon but leaves the cross-compiled
  // x86_64 slice unsigned. Sign the merged file so both slices verify before
  // electron-builder replaces this with the release identity.
  execFileSync("codesign", ["--force", "--sign", "-", output], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--strict", output], { stdio: "inherit" });
  if (!statSync(output).isFile() || statSync(output).size < 1024) {
    throw new Error("Native virtual-screen helper was not built.");
  }
  return output;
}

module.exports = { buildNativeVirtualDisplay };
