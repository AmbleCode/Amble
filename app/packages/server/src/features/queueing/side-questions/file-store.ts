import { mkdir, readFile, rename, writeFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { BusyBehaviorStore } from "./preferences.js";

export function createBusyBehaviorFileStore(path: string): BusyBehaviorStore {
  return new BusyBehaviorStore({
    read: async () => {
      try {
        return JSON.parse(await readFile(path, "utf8")) as unknown;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
        throw new Error("BUSY_BEHAVIOR_UNAVAILABLE", { cause: error });
      }
    },
    write: async (values) => {
      await mkdir(dirname(path), { recursive: true });
      const temporary = `${path}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(values), { mode: 0o600, flag: "wx" });
        await rename(temporary, path);
      } finally {
        await rm(temporary, { force: true });
      }
    },
  });
}
