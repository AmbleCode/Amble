import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stat, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  SlackStateStore,
  MAX_SLACK_RECEIPTS,
  MAX_SLACK_CONVERSATIONS,
  type SlackState,
} from "./store.js";
import type { SlackInboundJob } from "./types.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const job: SlackInboundJob = {
  id: "job-1",
  installationId: "install-1",
  teamId: "TEAM",
  userId: "USER",
  channelId: "CHAN",
  threadTs: "123.456",
  messageTs: "123.456",
  mode: "chat",
  projectId: null,
  text: "",
  operation: "message",
  expiresAt: "2099-10-07T20:00:00+00:00",
};
function receipt(expiresAt = job.expiresAt): SlackState["receipts"][string] {
  return {
    connectionId: "connection-1",
    revision: "revision-1",
    fingerprint: "a".repeat(64),
    job: { ...job, expiresAt },
    phase: "settled",
    result: { connectionId: "connection-1", jobId: job.id, status: "completed", text: "done" },
  };
}
describe("bounded private Slack state", () => {
  let directory: string, store: SlackStateStore;
  beforeEach(async () => {
    directory = await createTempDir("amble-slack-store-fixture-", { cleanup: "manual" });
    store = new SlackStateStore(directory);
  });
  afterEach(async () => {
    const target = path.resolve(directory);
    expect(path.dirname(target)).toBe(path.resolve(os.tmpdir()));
    expect(path.basename(target).startsWith("amble-slack-store-fixture-")).toBe(true);
    await removeTempDir(target);
  });
  it("uses atomic private storage and retains validation after reload", async () => {
    await store.update((state) => {
      state.receipts["receipt-1"] = receipt();
    });
    expect((await store.load()).receipts["receipt-1"]).toEqual(receipt());
    if (process.platform !== "win32")
      expect((await stat(path.join(directory, "state.json"))).mode & 0o777).toBe(0o600);
    await writeFile(
      path.join(directory, "state.json"),
      '{"version":1,"connections":[],"receipts":{},"conversations":{},"unexpected":true}',
    );
    await expect(store.load()).rejects.toThrow();
  });
  it("refuses receipt overflow without dropping unexpired replay protection", async () => {
    await store.update((state) => {
      for (let index = 0; index < MAX_SLACK_RECEIPTS; index++)
        state.receipts[`receipt-${index}`] = receipt();
    });
    await expect(
      store.update((state) => {
        state.receipts["overflow"] = receipt();
      }),
    ).rejects.toThrow();
    expect(Object.keys((await store.load()).receipts)).toHaveLength(MAX_SLACK_RECEIPTS);
  });
  it("only prunes terminal receipts after expiry and retention; uncertain delivery stays", async () => {
    await store.update((state) => {
      state.receipts.live = receipt();
      state.receipts.old = receipt("2000-01-01T00:00:00Z");
      const unknown = receipt("2000-01-01T00:00:00Z");
      delete unknown.result;
      unknown.phase = "sending";
      state.receipts.unknown = unknown;
    });
    await store.update(() => {});
    expect(Object.keys((await store.load()).receipts).sort()).toEqual(["live", "unknown"]);
  });
  it("bounds conversation retention without deleting existing mappings", async () => {
    await store.update((state) => {
      for (let index = 0; index < MAX_SLACK_CONVERSATIONS; index++)
        state.conversations[`thread-${index}`] = {
          agentId: `agent-${index}`,
          workspaceId: "workspace-1",
        };
    });
    await expect(
      store.update((state) => {
        state.conversations.overflow = { agentId: "overflow", workspaceId: "workspace-1" };
      }),
    ).rejects.toThrow();
    expect(Object.keys((await store.load()).conversations)).toHaveLength(MAX_SLACK_CONVERSATIONS);
  });
});
