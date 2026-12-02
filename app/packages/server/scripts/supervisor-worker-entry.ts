import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Established daemon worker selection, including Electron Node mode. No replay-worker opt-in. */
export function resolveSupervisorWorkerEntry(scriptUrl: string, devMode: boolean): string {
  if (devMode) {
    const candidate = fileURLToPath(new URL("../src/server/daemon-worker.ts", scriptUrl));
    if (!existsSync(candidate)) throw new Error(`Dev worker entry not found: ${candidate}`);
    return candidate;
  }
  const candidates = [
    "../server/server/daemon-worker.js",
    "../dist/server/server/daemon-worker.js",
    "../src/server/daemon-worker.ts",
    "../../src/server/daemon-worker.ts",
  ].map((relative) => fileURLToPath(new URL(relative, scriptUrl)));
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!;
}
