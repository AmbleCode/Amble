import { describe, expect, it } from "vitest";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { SharedQueueState } from "./store";
import { mergePendingQueue, presentQueuedText } from "./model";

const local = { id: "request", text: "Latest local text", attachments: [{ private: true }] };
function entry(patch: Partial<SharedQueueEntry> = {}): SharedQueueEntry {
  return {
    id: "request",
    text: "Host summary",
    attachmentCount: 0,
    sourceId: "mac",
    sourceLabel: "Robinsons-Macbook-Air",
    agentId: "agent",
    workspaceId: "workspace",
    agentLabel: "Conversation",
    order: 2,
    online: true,
    ...patch,
  };
}
function snapshot(entries: SharedQueueEntry[]): SharedQueueState {
  return {
    sourceId: "mac",
    sourceLabel: "Robinsons-Macbook-Air",
    revision: 1,
    status: "synced",
    entries,
  };
}

describe("one pending queue", () => {
  it("merges local and remote requests in host order, appending not-yet-shared local requests", () => {
    const pending = { ...local, id: "unsynced" };
    const rows = mergePendingQueue({
      agentId: "agent",
      local: [local, pending],
      shared: snapshot([
        entry(),
        entry({ sourceId: "phone", sourceLabel: "Robinson's iPhone", order: 1 }),
      ]),
    });
    expect(rows.map((row) => [row.sourceLabel, row.local?.id])).toEqual([
      ["Robinson's iPhone", undefined],
      ["Robinsons-Macbook-Air", "request"],
      ["Robinsons-Macbook-Air", "unsynced"],
    ]);
    expect(rows[1].local).toBe(local);
    expect(rows[1]).toMatchObject({ text: local.text, attachmentCount: 1 });
    expect(new Set(rows.map((row) => row.key)).size).toBe(3);
  });
  it("does not deduplicate matching message IDs from different devices or mix agents", () => {
    const rows = mergePendingQueue({
      agentId: "agent",
      local: [local],
      shared: snapshot([
        entry(),
        entry({ sourceId: "phone" }),
        entry({ agentId: "another-agent" }),
      ]),
    });
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.local)).toHaveLength(1);
  });
  it("keeps offline attachment requests and own host-only requests visible without local actions", () => {
    const rows = mergePendingQueue({
      agentId: "agent",
      local: [],
      shared: snapshot([entry({ online: false, attachmentCount: 2 })]),
    });
    expect(rows[0]).toMatchObject({ online: false, attachmentCount: 2, local: undefined });
    expect(rows[0].shared?.sourceId).toBe("mac");
  });
  it("does not resurrect retired local requests or retire another device's matching ID", () => {
    const shared = {
      ...snapshot([entry({ sourceId: "phone" })]),
      retired: [{ sourceId: "mac", agentId: "agent", id: local.id }],
    };
    expect(mergePendingQueue({ agentId: "agent", local: [local], shared })).toEqual([
      expect.objectContaining({
        local: undefined,
        shared: expect.objectContaining({ sourceId: "phone" }),
      }),
    ]);
  });
  it("shows local requests once while waiting for publisher identity, including older hosts", () => {
    const shared = { ...snapshot([entry()]), sourceId: undefined, status: "unsupported" as const };
    expect(mergePendingQueue({ agentId: "agent", local: [local], shared })).toHaveLength(1);
    expect(mergePendingQueue({ agentId: "agent", local: [local] })[0].sourceLabel).toBe(
      "This device",
    );
  });
  it("shows this device's rows in its send order while the host still has the old one", () => {
    const item = (id: string) => ({ id, text: id, attachments: [] });
    const shared = snapshot([
      entry({ id: "a", order: 1 }),
      entry({ id: "remote", sourceId: "phone", order: 2 }),
      entry({ id: "b", order: 3 }),
    ]);
    const rows = mergePendingQueue({
      agentId: "agent",
      local: [item("b"), item("a"), item("unsynced")],
      shared,
    });
    expect(rows.map((row) => row.local?.id ?? row.shared?.id)).toEqual([
      "b",
      "remote",
      "a",
      "unsynced",
    ]);
  });
  it("handles empty queues without placeholder rows", () => {
    expect(mergePendingQueue({ agentId: "agent", local: [], shared: snapshot([]) })).toEqual([]);
  });
});

describe("queued text presentation", () => {
  it("strips saved guidance from a queued request and shows no mode label", () => {
    expect(presentQueuedText(buildTaskModePrompt({ mode: "debug", text: "Fix checkout" }))).toEqual(
      { text: "Fix checkout" },
    );
    // The wire text keeps its guidance for older hosts; the row never interprets it.
    const framed = buildTaskModePrompt({ mode: "plan", text: "  Plan the migration  " });
    expect(presentQueuedText(framed)).toEqual({ text: "  Plan the migration  " });
    expect(framed).toContain("--- Amble task mode: plan (this request only) ---");
  });

  it("leaves unframed and partial guidance alone", () => {
    expect(presentQueuedText("Fix checkout")).toEqual({ text: "Fix checkout" });
    expect(presentQueuedText(buildTaskModePrompt({ mode: "agent", text: "Fix checkout" }))).toEqual(
      { text: "Fix checkout" },
    );
    const incomplete =
      "Fix checkout\n\n--- Amble task mode: ask (this request only) ---\nThese instructions apply only.";
    expect(presentQueuedText(incomplete)).toEqual({ text: incomplete });
    const lookalike = "Explain what --- Amble task mode: ask (this request only) --- means.";
    expect(presentQueuedText(lookalike)).toEqual({ text: lookalike });
  });
});
