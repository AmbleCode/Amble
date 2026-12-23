import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { PrivateFileChatState } from "./state.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";
let directory: string;
beforeEach(() => {
  directory = createTempDirSync("amble-sdk-state-", { cleanup: "manual" });
});
afterEach(() => {
  removeTempDirSync(directory);
});
it("persists subscriptions, polling offsets, retry data and lists across restart", async () => {
  const state = new PrivateFileChatState(directory);
  await state.connect();
  await state.subscribe("thread-1");
  await state.set("telegram:offset", 123);
  await state.set("telegram:retry", { id: 45 });
  await state.appendToList("history", "first", { maxLength: 2 });
  await state.appendToList("history", "second", { maxLength: 2 });
  await state.appendToList("history", "third", { maxLength: 2 });
  await state.disconnect();
  const restored = new PrivateFileChatState(directory);
  await restored.connect();
  expect(await restored.isSubscribed("thread-1")).toBe(true);
  expect(await restored.get("telegram:offset")).toBe(123);
  expect(await restored.get("telegram:retry")).toEqual({ id: 45 });
  expect(await restored.getList("history")).toEqual(["second", "third"]);
  await restored.disconnect();
});
it("makes deduplication admission atomic in the canonical daemon", async () => {
  const state = new PrivateFileChatState(directory);
  await state.connect();
  const accepted = await Promise.all(
    Array.from({ length: 20 }, () => state.setIfNotExists("event-1", "value")),
  );
  expect(accepted.filter(Boolean)).toHaveLength(1);
  await state.disconnect();
});
it("honors zero TTL so SDK preclaims cannot swallow a failed host admission", async () => {
  const state = new PrivateFileChatState(directory);
  await state.connect();
  expect(await state.setIfNotExists("dedupe:event", true, 0)).toBe(true);
  expect(await state.setIfNotExists("dedupe:event", true, 0)).toBe(true);
  await state.disconnect();
});
it("honors cache expiry and prevents writes after disposal", async () => {
  const state = new PrivateFileChatState(directory);
  await state.connect();
  await state.set("expired", "old", 1);
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(await state.get("expired")).toBeNull();
  expect(await state.setIfNotExists("expired", "new")).toBe(true);
  await state.disconnect();
  await expect(state.set("late", "secret")).rejects.toThrow("CHANNEL_SDK_STATE_CLOSED");
});
it("refuses corrupt or oversized retained state without replacing it", async () => {
  writeFileSync(path.join(directory, "sdk-state.json"), "corrupt");
  await expect(new PrivateFileChatState(directory).connect()).rejects.toThrow();
  writeFileSync(path.join(directory, "sdk-state.json"), "x".repeat(8_388_609));
  await expect(new PrivateFileChatState(directory).connect()).rejects.toThrow(
    "CHANNEL_SDK_STATE_INVALID",
  );
});
