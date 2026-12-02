const { execFileSync } = require("node:child_process");
const { mkdirSync, statSync, unlinkSync } = require("node:fs");
const path = require("node:path");

/**
 * Build the macOS system-audio capture helper.
 *
 * The helper streams interleaved stereo Float32 PCM on stdout and fixed status
 * tokens on stderr. Packaging fails loudly if the Swift toolchain or the source
 * is missing: a silently skipped helper would ship an app whose Remote Desktop
 * audio path fails only at runtime, so this throws rather than returning early.
 *
 * Deployment target is macOS 13, matching the app's floor. The only
 * macOS 15-only API used (SCStreamConfiguration.captureMicrophone) is behind an
 * `#available` guard, so the lower target compiles unchanged.
 */
function buildNativeDesktopAudio(arch, outputDirectory) {
  if (!["arm64", "x64", "universal"].includes(arch)) {
    throw new Error("Unsupported macOS system-audio architecture.");
  }
  const root = path.resolve(__dirname, "..");
  const sourceDir = path.join(root, "toolchain", "native-desktop-audio", "source");
  const source = path.join(sourceDir, "amble-audio.swift");
  const convert = path.join(sourceDir, "AmbleAudioConvert.swift");
  // Packaging uses generated dist output; direct development callers keep their runtime path.
  const directory =
    outputDirectory || path.join(root, "toolchain", "native-desktop-audio", "runtime");
  const output = path.join(directory, "amble-audio");
  mkdirSync(directory, { recursive: true });

  // SwiftPM's driver is selected through xcrun so the active Xcode SDK is used.
  const frameworks = [
    "-framework",
    "ScreenCaptureKit",
    "-framework",
    "CoreMedia",
    "-framework",
    "CoreGraphics",
    "-framework",
    "Foundation",
    "-framework",
    "AudioToolbox",
  ];

  // macOS 13 matches the app's minimum; SCStreamConfiguration.captureMicrophone
  // is the only newer API and stays behind an #available guard.
  //
  // The caller-facing arch names (electron-builder's "x64") are not the same as
  // LLVM target triples, which use "x86_64". Normalize here so an x86_64 slice
  // does not reach swiftc as the unsupported target "x64".
  const target = (targetArch) => {
    const triple = targetArch === "x64" ? "x86_64" : targetArch;
    return `${triple}-apple-macos13.0`;
  };

  const compile = (targetArch, destination) => {
    // swiftc takes the deployment floor from the -target triple; it rejects the
    // clang-only -mmacosx-version-min flag.
    execFileSync(
      "xcrun",
      [
        "swiftc",
        "-O",
        "-parse-as-library",
        "-target",
        target(targetArch),
        ...frameworks,
        convert,
        source,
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
  } else {
    compile(arch, output);
  }

  // Ad-hoc sign both slices so they verify before electron-builder applies the
  // release identity, mirroring the virtual-display helper.
  execFileSync("codesign", ["--force", "--sign", "-", output], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--strict", output], { stdio: "inherit" });

  if (!statSync(output).isFile() || statSync(output).size < 1024) {
    throw new Error("Native system-audio helper was not built.");
  }
  return output;
}

/**
 * Compile the synthetic conversion tests. Kept out of the shipping binary and
 * out of the packaged runtime: these assert layout handling in memory and never
 * print sample values.
 */
function buildNativeDesktopAudioConversionTests(outputPath) {
  const root = path.resolve(__dirname, "..");
  const sourceDir = path.join(root, "toolchain", "native-desktop-audio", "source");
  const convert = path.join(sourceDir, "AmbleAudioConvert.swift");
  const tests = path.join(sourceDir, "AmbleAudioConvertTests.swift");
  const destination =
    outputPath ||
    path.join(root, "toolchain", "native-desktop-audio", "runtime", "amble-audio-convert-tests");
  mkdirSync(path.dirname(destination), { recursive: true });
  execFileSync(
    "xcrun",
    [
      "swiftc",
      "-O",
      "-parse-as-library",
      "-target",
      `${process.arch === "x64" ? "x86_64" : "arm64"}-apple-macos13.0`,
      "-framework",
      "AudioToolbox",
      "-framework",
      "Foundation",
      convert,
      tests,
      "-o",
      destination,
    ],
    { stdio: "inherit" },
  );
  return destination;
}

module.exports = { buildNativeDesktopAudio, buildNativeDesktopAudioConversionTests };
