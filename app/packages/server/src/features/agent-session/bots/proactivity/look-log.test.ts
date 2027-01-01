import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { createLookLog, lookFromTimeline } from "./look-log.js";
import type { AgentTimelineItem } from "../../../../server/agent/agent-sdk-types.js";

let directory: string;
beforeEach(async () => {
  directory = await createTempDir("look-log-");
});
afterEach(() => removeTempDir(directory));

const items: AgentTimelineItem[] = [
  { type: "assistant_message", text: "Earlier reply" },
  { type: "user_message", text: "look", clientMessageId: "look:1" },
  { type: "assistant_message", text: "The invoice is due." },
];

describe("Bot look log", () => {
  it("reads only what followed the look's own prompt", () => {
    expect(lookFromTimeline(items, "look:1")).toEqual({ read: [], said: "The invoice is due." });
    expect(lookFromTimeline(items, "look:2")).toEqual({ read: [], said: null });
  });

  it("closes a running look and lists it for its conversation only", async () => {
    const log = createLookLog(directory, async () => items);
    await log.started({ id: "look:1", agentId: "scout", at: 5, when: "morning" });
    await log.finished("scout", { failed: false, costUsd: 0.02 });
    expect(await log.list(["scout"])).toMatchObject([{ outcome: "raised", costUsd: 0.02 }]);
    expect(await log.list(["other"])).toEqual([]);
  });

  it("marks a look the host did not finish as failed", async () => {
    await createLookLog(directory, async () => []).started({
      id: "look:1",
      agentId: "scout",
      at: 5,
      when: "scheduled",
    });
    const reopened = createLookLog(directory, async () => []);
    expect(await reopened.list(["scout"])).toMatchObject([{ outcome: "failed" }]);
  });
});
