/** Each Bot's run schedule as this computer keeps it, so every device uses the same choice. */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { BotRunScheduleService, FileBotRunScheduleStore } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const owner = { actor: "owner", current: () => true };
const roots: string[] = [];
afterEach(async () => {
  for (const directory of roots.splice(0)) await removeTempDir(directory);
});
async function computer() {
  const directory = await createTempDir("amble-bot-run-schedule-test-", { cleanup: "manual" });
  roots.push(directory);
  const open = () => new BotRunScheduleService(new FileBotRunScheduleStore(directory));
  return { directory, open };
}
const read = { action: "run_schedule", botId: "researcher" } as const;
const write = (type: "off" | "hourly", updatedAt: number) => ({
  action: "set_run_schedule" as const,
  botId: "researcher",
  saved: { runSchedule: { type }, updatedAt },
});

test("one device's choice is what the next one reads, and an older write never replaces it", async () => {
  const f = await computer();
  await expect(f.open().execute(owner, read)).resolves.toEqual({
    type: "run_schedule",
    botId: "researcher",
    saved: null,
  });
  await f.open().execute(owner, write("off", 20));
  await expect(f.open().execute(owner, write("hourly", 10))).resolves.toMatchObject({
    saved: { runSchedule: { type: "off" }, updatedAt: 20 },
  });
  await expect(f.open().chosen("researcher")).resolves.toEqual({ type: "off" });
  await expect(f.open().chosen("writer")).resolves.toBeUndefined();
});

test.each(["viewer", "agent"])("a %s can neither read nor change it", async (actor) => {
  const f = await computer();
  const access = { actor, current: () => true };
  await expect(f.open().execute(access, read)).rejects.toThrow("BOTS_DENIED");
  await expect(f.open().execute(access, write("off", 1))).rejects.toThrow("BOTS_DENIED");
});

test("a damaged file is unavailable, never read as nothing chosen", async () => {
  const f = await computer();
  await writeFile(path.join(f.directory, "run-schedules.json"), "{broken", "utf8");
  await expect(f.open().execute(owner, read)).rejects.toThrow("BOTS_UNAVAILABLE");
  await expect(f.open().execute(owner, write("hourly", 5))).rejects.toThrow("BOTS_UNAVAILABLE");
  await expect(f.open().chosen("researcher")).rejects.toThrow("BOT_RUN_SCHEDULE_UNAVAILABLE");
});
