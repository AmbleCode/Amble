import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const output = mkdtempSync(join(tmpdir(), "amble-preview-media-"));
try {
  const executable = join(output, "media-tests");
  execFileSync(
    "xcrun",
    [
      "swiftc",
      resolve(directory, "../ios/PreviewMediaAuthorization.swift"),
      resolve(directory, "../ios/PreviewMediaSystemPrompt.swift"),
      resolve(directory, "../ios/PreviewContactHold.swift"),
      resolve(directory, "../ios/PreviewDeparture.swift"),
      resolve(directory, "../ios/PreviewLocationPolicy.swift"),
      join(directory, "media-authorization.swift"),
      "-o",
      executable,
    ],
    { stdio: "inherit" },
  );
  execFileSync(executable, { stdio: "inherit" });
} finally {
  rmSync(output, { recursive: true, force: true });
}
