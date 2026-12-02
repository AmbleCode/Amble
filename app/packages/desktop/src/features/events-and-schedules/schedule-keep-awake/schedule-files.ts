import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { KeepAwakeSchedule } from "./keep-awake.js";

/**
 * Reads the local daemon's schedule records (`<home>/schedules/<id>.json`) without a daemon
 * round trip. Unreadable or malformed files are ignored: a bad record must not hold the
 * computer awake or break the poll.
 */
export async function readLocalScheduleSummaries(home: string): Promise<KeepAwakeSchedule[]> {
  const dir = path.join(home, "schedules");
  let names: string[];
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith(".json"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const out: KeepAwakeSchedule[] = [];
  for (const name of names) {
    try {
      const parsed: unknown = JSON.parse(await readFile(path.join(dir, name), "utf8"));
      if (!parsed || typeof parsed !== "object") continue;
      const record = parsed as {
        status?: unknown;
        nextRunAt?: unknown;
        cadence?: { type?: unknown };
      };
      if (typeof record.status !== "string" || typeof record.cadence?.type !== "string") continue;
      out.push({
        status: record.status,
        cadenceType: record.cadence.type,
        nextRunAt: typeof record.nextRunAt === "string" ? record.nextRunAt : null,
      });
    } catch {
      continue;
    }
  }
  return out;
}
