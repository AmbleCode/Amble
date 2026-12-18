import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createQueuedMessageDetails } from "./details.js";

let home = "";
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "queue-details-"));
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

const open = () =>
  createQueuedMessageDetails(join(home, "details.json"), (error) => {
    throw error;
  });

test("keeps a queued message's device name across a restart", async () => {
  await open().record("agent", "one", { deviceName: "Study Mac" });
  const reopened = open();
  expect(await reopened.read("agent", "one")).toEqual({ deviceName: "Study Mac" });
  expect(await reopened.read("agent", "two")).toBeUndefined();
});
