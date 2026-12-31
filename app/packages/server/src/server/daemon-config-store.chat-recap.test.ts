import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { afterEach, expect, it } from "vitest";
import { DaemonConfigStore } from "./daemon-config-store.js";
import { loadPersistedConfig } from "./persisted-config.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const home = createTempDirSync("amble-recap-config-", { cleanup: "manual" });
afterEach(() => removeTempDirSync(home));

it("keeps recaps and automatic compaction off until set, then persists them", async () => {
  const initial = MutableDaemonConfigSchema.parse({
    mcp: { injectIntoAgents: false },
    relay: { enabled: false },
  });
  const store = new DaemonConfigStore(home, initial);
  expect(store.get().chatRecaps).toBe(false);
  expect(store.get().autoCompactAtPercent).toBe(0);
  await store.patch({ chatRecaps: true, autoCompactAtPercent: 70 });
  expect(loadPersistedConfig(home).daemon).toMatchObject({
    chatRecaps: true,
    autoCompactAtPercent: 70,
  });
  const reopened = new DaemonConfigStore(home, initial).get();
  expect(reopened.chatRecaps).toBe(true);
  expect(reopened.autoCompactAtPercent).toBe(70);
});
