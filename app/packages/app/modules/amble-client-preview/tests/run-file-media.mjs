import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") {
  throw new Error("The Swift file-media gateway checks require macOS and Xcode.");
}
const directory = dirname(fileURLToPath(import.meta.url));
const output = mkdtempSync(join(tmpdir(), "amble-file-media-checks-"));
try {
  const sources = ["PreviewIdentity", "FileMediaGateway"].map((name) =>
    resolve(directory, "../ios", `${name}.swift`),
  );
  const executable = join(output, "file-media-tests");
  execFileSync(
    "xcrun",
    ["swiftc", ...sources, join(directory, "file-media/main.swift"), "-o", executable],
    {
      stdio: "inherit",
      timeout: 60_000,
    },
  );
  execFileSync(executable, [], { stdio: "inherit", timeout: 30_000 });
  const sdk = execFileSync("xcrun", ["--sdk", "iphonesimulator", "--show-sdk-path"], {
    encoding: "utf8",
  }).trim();
  execFileSync(
    "xcrun",
    ["swiftc", "-typecheck", "-sdk", sdk, "-target", "arm64-apple-ios15.1-simulator", ...sources],
    {
      stdio: "inherit",
      timeout: 60_000,
    },
  );
} finally {
  rmSync(output, { recursive: true, force: true });
}
