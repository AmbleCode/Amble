import { readFile, rename, writeFile } from "node:fs/promises";
import type { PendingForgetStore } from "./remote-engine.js";

async function persist(file: string, text: string): Promise<void> {
  try {
    await writeFile(`${file}.tmp`, text, { mode: 0o600 });
    await rename(`${file}.tmp`, file);
  } catch {
    // The removal is still held in memory for this run.
  }
}

export async function createPendingForgetStore(file: string): Promise<PendingForgetStore> {
  let initial: string[] = [];
  try {
    const saved: unknown = JSON.parse(await readFile(file, "utf8"));
    if (Array.isArray(saved)) initial = saved.filter((id): id is string => typeof id === "string");
  } catch {
    // Nothing is waiting.
  }
  // One write at a time, so the last list given is the one left on disk.
  let queue = Promise.resolve();
  return {
    initial,
    save(deviceIds) {
      const text = JSON.stringify(deviceIds);
      queue = queue.then(() => persist(file, text));
    },
    settled: () => queue,
  };
}
