const { execFileSync } = require("node:child_process");
const { mkdirSync, statSync, unlinkSync } = require("node:fs");
const path = require("node:path");

/** Compile the macOS password-field check used by "Ask about your screen". */
function buildNativeScreenGuard(arch, outputDirectory) {
  if (!["arm64", "x64", "universal"].includes(arch))
    throw new Error("Unsupported macOS screen guard architecture.");
  const root = path.resolve(__dirname, "..");
  const source = path.join(root, "src", "features", "screen-ask", "guard-macos.swift");
  const directory = outputDirectory || path.join(root, "dist", "native-screen-guard");
  const output = path.join(directory, "amble-screen-guard");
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
    throw new Error("Native screen guard helper was not built.");
  return output;
}

module.exports = { buildNativeScreenGuard };
