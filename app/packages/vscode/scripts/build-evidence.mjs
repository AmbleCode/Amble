import { isAbsolute, join, resolve } from "node:path";
import { existsSync, statSync } from "node:fs";

/** Keep isolated producer evidence outside the checkout without claiming ledger ownership. */
export function studioExportEvidence(repository, directory, now = new Date()) {
  if (
    directory !== undefined &&
    (typeof directory !== "string" ||
      !directory ||
      directory.includes("\0") ||
      !isAbsolute(directory) ||
      (existsSync(directory) && !statSync(directory).isDirectory()))
  )
    throw new Error("AMBLE_STUDIO_EVIDENCE_DIRECTORY_INVALID");
  return {
    candidate: join(
      directory === undefined
        ? join(repository, "output/vscode-studio/bundles")
        : resolve(directory),
      now.toISOString().replaceAll(/[:.]/g, "-"),
    ),
    appendReleaseLedger: directory === undefined,
  };
}
