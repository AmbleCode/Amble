import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/** When the last automatic check finished, so a restart does not re-run a recent check. */
export interface AutomaticUpdateStateStore {
  read(): Promise<{ lastCheckedAt: string } | null>;
  recordCheck(lastCheckedAt: string): Promise<void>;
}

/** Private host state beside the managed CLIs, not part of daemon config. */
export function createFileAutomaticUpdateState(filePath: string): AutomaticUpdateStateStore {
  return {
    async read() {
      try {
        const value: unknown = JSON.parse(await readFile(filePath, "utf8"));
        if (typeof value !== "object" || value === null) return null;
        const lastCheckedAt = (value as Record<string, unknown>).lastCheckedAt;
        return typeof lastCheckedAt === "string" ? { lastCheckedAt } : null;
      } catch {
        return null;
      }
    },
    async recordCheck(lastCheckedAt) {
      await mkdir(path.dirname(filePath), { recursive: true });
      const temporary = `${filePath}.${process.pid}.tmp`;
      await writeFile(temporary, `${JSON.stringify({ lastCheckedAt })}\n`, "utf8");
      await rename(temporary, filePath);
    },
  };
}
