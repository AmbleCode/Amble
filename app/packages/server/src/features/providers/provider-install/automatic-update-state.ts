import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AutomaticProviderUpdateStatus } from "@getpaseo/protocol/messages";

/**
 * When the last automatic check finished, so a restart does not re-run a recent check, and its
 * result, so Settings can show it again. The result is validated where it is reported. `pins`
 * names the versions that check compared against, so a new Amble release checks at once.
 */
export interface AutomaticUpdateStateStore {
  read(): Promise<{
    lastCheckedAt: string;
    status?: AutomaticProviderUpdateStatus;
    pins?: string;
  } | null>;
  recordCheck(
    lastCheckedAt: string,
    status?: AutomaticProviderUpdateStatus,
    pins?: string,
  ): Promise<void>;
}

/** Private host state beside the managed CLIs, not part of daemon config. */
export function createFileAutomaticUpdateState(filePath: string): AutomaticUpdateStateStore {
  return {
    async read() {
      try {
        const value: unknown = JSON.parse(await readFile(filePath, "utf8"));
        if (typeof value !== "object" || value === null) return null;
        const { lastCheckedAt, status, pins } = value as Record<string, unknown>;
        if (typeof lastCheckedAt !== "string") return null;
        return {
          lastCheckedAt,
          ...(typeof status === "object" && status !== null
            ? { status: status as AutomaticProviderUpdateStatus }
            : {}),
          ...(typeof pins === "string" ? { pins } : {}),
        };
      } catch {
        return null;
      }
    },
    async recordCheck(lastCheckedAt, status, pins) {
      await mkdir(path.dirname(filePath), { recursive: true });
      const temporary = `${filePath}.${process.pid}.tmp`;
      await writeFile(temporary, `${JSON.stringify({ lastCheckedAt, status, pins })}\n`, "utf8");
      await rename(temporary, filePath);
    },
  };
}
