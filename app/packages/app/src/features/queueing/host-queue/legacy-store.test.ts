import { afterEach, describe, expect, it, vi } from "vitest";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import {
  applyLegacySnapshot,
  legacyEntriesFor,
  useLegacyQueueStore,
  watchLegacyQueue,
  type LegacyQueueClient,
} from "./legacy-store";

const entry = (id: string, agentId: string, order: number): SharedQueueEntry => ({
  id,
  text: id,
  attachmentCount: 0,
  agentId,
  workspaceId: null,
  agentLabel: "Chat",
  sourceId: "old-app",
  sourceLabel: "Old phone",
  order,
  online: false,
});

describe("old shared queue", () => {
  afterEach(() => useLegacyQueueStore.setState({ hosts: {} }));

  it("shows a chat's entries in the host's order and ignores a stale reply", () => {
    applyLegacySnapshot("host", {
      revision: 2,
      entries: [entry("b", "agent", 2), entry("a", "agent", 1), entry("c", "other", 0)],
    });
    applyLegacySnapshot("host", { revision: 1, entries: [] });
    const shown = legacyEntriesFor(useLegacyQueueStore.getState().hosts.host, "agent");
    expect(shown.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("asks only a host that has a shared queue", async () => {
    const listSharedQueue = vi.fn(async () => ({ revision: 1, entries: [] }));
    const client = (supported: boolean) =>
      ({
        listSharedQueue,
        on: () => () => {},
        subscribeConnectionStatus: () => () => {},
        getLastServerInfoMessage: () => ({ features: { sharedPendingQueue: supported } }),
      }) as unknown as LegacyQueueClient;
    watchLegacyQueue(client(false), "old")();
    expect(listSharedQueue).not.toHaveBeenCalled();
    watchLegacyQueue(client(true), "host")();
    expect(listSharedQueue).toHaveBeenCalledTimes(1);
  });
});
