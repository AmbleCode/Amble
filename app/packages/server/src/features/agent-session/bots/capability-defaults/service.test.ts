import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { BotCapabilityDefaultsService, FileBotCapabilityDefaultsStore } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const owner = { actor: "owner", current: () => true };
const policy = { research: false, memory: true, connectedApps: false, learning: false };
const read = { action: "capability_defaults" } as const;
const write = { action: "set_capability_defaults", policy } as const;
const roots: string[] = [];
afterEach(async () => {
  for (const directory of roots.splice(0)) await removeTempDir(directory);
});
async function computer() {
  const directory = await createTempDir("amble-bot-capability-defaults-", { cleanup: "manual" });
  roots.push(directory);
  const changed = vi.fn();
  const open = () =>
    new BotCapabilityDefaultsService(new FileBotCapabilityDefaultsStore(directory), changed);
  return { directory, open, changed };
}

test("the Owner's defaults survive a restart and report what they replaced", async () => {
  const f = await computer();
  await expect(f.open().execute(owner, read)).resolves.toEqual({
    type: "capability_defaults",
    policy: null,
  });
  await f.open().execute(owner, write);
  await expect(f.open().current()).resolves.toEqual(policy);
  expect(f.changed).toHaveBeenCalledExactlyOnceWith(null, policy);
});

test.each(["viewer", "agent"])("a %s can neither read nor change them", async (actor) => {
  const f = await computer();
  const access = { actor, current: () => true };
  await expect(f.open().execute(access, read)).rejects.toThrow("BOTS_DENIED");
  await expect(f.open().execute(access, write)).rejects.toThrow("BOTS_DENIED");
  await expect(f.open().current()).resolves.toBeNull();
  expect(f.changed).not.toHaveBeenCalled();
});

test("a damaged file is unavailable, never read as a choice", async () => {
  const f = await computer();
  await writeFile(path.join(f.directory, "capability-defaults.json"), "{broken", "utf8");
  await expect(f.open().execute(owner, read)).rejects.toThrow("BOTS_UNAVAILABLE");
  await expect(f.open().execute(owner, write)).rejects.toThrow("BOTS_UNAVAILABLE");
  await expect(f.open().current()).rejects.toThrow();
});
