import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { createBotsProactivityRpc } from "./rpc.js";
import { ProactivitySettingsStore } from "./settings.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function setup() {
  const dir = mkdtempSync(path.join(tmpdir(), "amble-proactivity-rpc-"));
  dirs.push(dir);
  return createBotsProactivityRpc(new ProactivitySettingsStore(dir));
}
const owner = { ownerAllowed: () => true };

test("only the owner reads or writes, checked before parsing", async () => {
  const rpc = setup();
  await expect(rpc.execute({ ownerAllowed: () => false }, "not even a request")).rejects.toThrow(
    "BOT_PROACTIVITY_DENIED",
  );
});

test("an invalid request is refused and a set keeps the fields left out", async () => {
  const rpc = setup();
  await expect(
    rpc.execute(owner, { action: "set", settings: { lookTimes: ["noon"] } }),
  ).rejects.toThrow("BOT_PROACTIVITY_INVALID");
  const saved = await rpc.execute(owner, {
    action: "set",
    settings: { wantsToHear: ["trip changes"], lookTimes: [] },
  });
  expect(saved).toMatchObject({ enabled: true, wantsToHear: ["trip changes"], lookTimes: [] });
  expect(await rpc.execute(owner, { action: "get" })).toEqual(saved);
});

test("authority withdrawn before the write stops it", async () => {
  const rpc = setup();
  let calls = 0;
  await expect(
    rpc.execute(
      { ownerAllowed: () => ++calls < 2 },
      { action: "set", settings: { enabled: false } },
    ),
  ).rejects.toThrow("BOT_PROACTIVITY_DENIED");
  expect((await rpc.execute(owner, { action: "get" })).enabled).toBe(true);
});
