import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AutomaticProviderUpdateStatus } from "@getpaseo/protocol/messages";

/**
 * When the last automatic check finished, so a restart does not re-run a recent check, and its
 * result, so Settings can show it again. The result is validated where it is reported.
 */
export interface AutomaticUpdateStateStore {
  read(): Promise<{ lastCheckedAt: string; status?: AutomaticProviderUpdateStatus } | null>;
  recordCheck(lastCheckedAt: string, status?: AutomaticProviderUpdateStatus): Promise<void>;
}

/** Private host state beside the managed CLIs, not part of daemon config. */
export function createFileAutomaticUpdateState(filePath: string): AutomaticUpdateStateStore {
  return {
    async read() {
      try {
        const value: unknown = JSON.parse(await readFile(filePath, "utf8"));
        if (typeof value !== "object" || value === null) return null;
        const { lastCheckedAt, status } = value as Record<string, unknown>;
        if (typeof lastCheckedAt !== "string") return null;
        return typeof status === "object" && status !== null
          ? { lastCheckedAt, status: status as AutomaticProviderUpdateStatus }
          : { lastCheckedAt };
      } catch {
        return null;
      }
    },
    async recordCheck(lastCheckedAt, status) {
      await mkdir(path.dirname(filePath), { recursive: true });
      const temporary = `${filePath}.${process.pid}.tmp`;
      await writeFile(temporary, `${JSON.stringify({ lastCheckedAt, status })}\n`, "utf8");
      await rename(temporary, filePath);
    },
  };
}
