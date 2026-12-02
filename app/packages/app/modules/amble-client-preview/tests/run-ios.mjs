import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin")
  throw new Error("The iOS native preview checks require macOS and Xcode.");
const directory = dirname(fileURLToPath(import.meta.url));
const output = mkdtempSync(join(tmpdir(), "amble-ios-preview-checks-"));
try {
  const sources = ["PreviewIdentity", "PreviewFlowControl", "PreviewTrust", "PreviewGateway"].map(
    (name) => resolve(directory, "../ios", `${name}.swift`),
  );
  const executable = join(output, "native-tests");
  execFileSync("xcrun", ["swiftc", ...sources, join(directory, "main.swift"), "-o", executable], {
    stdio: "inherit",
  });
  execFileSync(executable, ["--gateway"], { stdio: "inherit", timeout: 90_000 });
} finally {
  rmSync(output, { recursive: true, force: true });
}
execFileSync(process.execPath, [join(directory, "run-file-media.mjs")], {
  stdio: "inherit",
  timeout: 180_000,
});
