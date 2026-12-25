import { describe, expect, it } from "vitest";
import { createRoutingController } from "./routing-controller";
import { createFakeClient, makeSnapshot } from "./test-fixtures";
import { AmbleRoutingError } from "./types";
import { createHostAmbleRoutingClient, type AmbleRoutingDaemonClient } from "./host-client";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function ids(controller: ReturnType<typeof createRoutingController>) {
  return controller.getState().entries.map((entry) => entry.id);
}

describe("routing controller", () => {
  it("refreshes the host's active entry and clears it when no entry can run", async () => {
    const options = { activeEntryId: "b" as string | undefined };
    const controller = createRoutingController({ client: createFakeClient(options) });
    await controller.load();
    await tick();
    expect(controller.getState().activeEntryId).toBe("b");
    options.activeEntryId = undefined;
    await controller.refreshUsage();
    expect(controller.getState().activeEntryId).toBeUndefined();
  });

  it("loads the list and usage", async () => {
    const client = createFakeClient({
      usage: [
        {
          entryId: "a",
          providerId: "direct-key-work",
          status: "cooling_down",
          resetsAt: "2026-10-27T20:00:00Z",
        },
      ],
    });
    const controller = createRoutingController({ client });
    expect(controller.getState().load.phase).toBe("loading");
    await controller.load();
    await tick();
    expect(controller.getState().load.phase).toBe("loaded");
    expect(ids(controller)).toEqual(["a", "b", "c"]);
    expect(controller.getState().usage[0]?.entryId).toBe("a");
  });

  it.each(["offline", "denied", "unsupported", "failed"] as const)(
    "reports a %s load failure as its own state",
    async (kind) => {
      const controller = createRoutingController({
        client: createFakeClient({ loadError: new AmbleRoutingError(kind) }),
      });
      await controller.load();
      expect(controller.getState().load).toMatchObject({ phase: "error", kind });
    },
  );

  it("treats an unknown load failure as failed, not empty", async () => {
    const controller = createRoutingController({
      client: createFakeClient({ loadError: new Error("boom") }),
    });
    await controller.load();
    expect(controller.getState().load).toMatchObject({ phase: "error", kind: "failed" });
  });

  it("keeps the list and marks usage stale when only usage fails", async () => {
    const controller = createRoutingController({
      client: createFakeClient({ usageError: new Error("down") }),
    });
    await controller.load();
    await tick();
    expect(controller.getState().load.phase).toBe("loaded");
    expect(controller.getState().usageStale).toBe(true);
  });

  it("saves a move against the loaded revision", async () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client });
    await controller.load();
    controller.move("b", -1);
    await tick();
    expect(ids(controller)).toEqual(["b", "a", "c"]);
    expect(client.saves).toHaveLength(1);
    expect(client.saves[0]?.expectedRevision).toBe("r1");
    expect(client.saves[0]?.list.entries.map((entry) => entry.id)).toEqual(["b", "a", "c"]);
    expect(controller.getState().saving).toBe(false);
  });

  it("saves a starting mode on one entry and removes it when cleared", async () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client });
    await controller.load();
    controller.setDefaultMode("b", "bypassPermissions");
    await tick();
    const saved = client.saves[0]?.list.entries;
    expect(saved?.find((entry) => entry.id === "b")?.defaultModeId).toBe("bypassPermissions");
    expect(saved?.find((entry) => entry.id === "a")).not.toHaveProperty("defaultModeId");
    controller.setDefaultMode("b", null);
    await tick();
    expect(client.saves[1]?.list.entries.find((entry) => entry.id === "b")).not.toHaveProperty(
      "defaultModeId",
    );
  });

  it("saves the mode-less provider opt-in on one entry and removes it when turned off", async () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client });
    await controller.load();
    controller.setAcceptProviderDefaultMode("b", true);
    await tick();
    const saved = client.saves[0]?.list.entries;
    expect(saved?.find((entry) => entry.id === "b")?.acceptProviderDefaultMode).toBe(true);
    expect(saved?.find((entry) => entry.id === "a")).not.toHaveProperty(
      "acceptProviderDefaultMode",
    );
    controller.setAcceptProviderDefaultMode("b", false);
    await tick();
    expect(client.saves[1]?.list.entries.find((entry) => entry.id === "b")).not.toHaveProperty(
      "acceptProviderDefaultMode",
    );
  });

  it("coalesces edits made while a save is in flight into one follow-up save", async () => {
    const client = createFakeClient({ manualSave: true });
    const controller = createRoutingController({ client });
    await controller.load();
    controller.move("b", -1);
    controller.move("c", -1);
    controller.setEnabled("a", false);
    expect(client.saves).toHaveLength(1);
    client.releaseSave();
    await tick();
    expect(client.saves).toHaveLength(2);
    expect(client.saves[1]?.expectedRevision).toBe("r2");
    expect(client.saves[1]?.list.entries.map((entry) => entry.id)).toEqual(["b", "c", "a"]);
    expect(client.saves[1]?.list.entries[2]?.enabled).toBe(false);
    client.releaseSave();
    await tick();
    expect(controller.getState().saving).toBe(false);
    expect(ids(controller)).toEqual(["b", "c", "a"]);
  });

  it("restores the confirmed list when a save fails", async () => {
    const controller = createRoutingController({
      client: createFakeClient({ saveError: () => new AmbleRoutingError("failed") }),
    });
    await controller.load();
    controller.removeEntry("a");
    expect(ids(controller)).toEqual(["b", "c"]);
    await tick();
    expect(ids(controller)).toEqual(["a", "b", "c"]);
    expect(controller.getState().saveError).toBe("failed");
  });

  it("keeps a denied save distinct and clears the error on the next edit", async () => {
    let fail = true;
    const controller = createRoutingController({
      client: createFakeClient({
        saveError: () => (fail ? new AmbleRoutingError("denied") : null),
      }),
    });
    await controller.load();
    controller.move("a", 1);
    await tick();
    expect(controller.getState().saveError).toBe("denied");
    fail = false;
    controller.move("a", 1);
    await tick();
    expect(controller.getState().saveError).toBeNull();
    expect(ids(controller)).toEqual(["b", "a", "c"]);
  });

  it("reloads quietly after a conflict and keeps the conflict message", async () => {
    let conflict = true;
    const controller = createRoutingController({
      client: createFakeClient({
        saveError: () => {
          if (!conflict) return null;
          conflict = false;
          return new AmbleRoutingError("conflict");
        },
      }),
    });
    await controller.load();
    controller.move("a", 1);
    await tick();
    await tick();
    expect(controller.getState().saveError).toBe("conflict");
    expect(controller.getState().load.phase).toBe("loaded");
  });

  it("rejects a duplicate provider and model pair", async () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client });
    await controller.load();
    expect(controller.addEntry({ providerId: "direct-key-work", modelId: "gpt-5" })).toBe(false);
    await tick();
    expect(client.saves).toHaveLength(0);
  });

  it("appends a new entry to the end of the order", async () => {
    const client = createFakeClient({
      snapshot: makeSnapshot({
        entries: [{ id: "a", providerId: "direct-key-work", modelId: "gpt-5" }],
      }),
    });
    const controller = createRoutingController({ client, createId: () => "new" });
    await controller.load();
    expect(controller.addEntry({ providerId: "cli-account-claude", modelId: "sonnet" })).toBe(true);
    await tick();
    expect(client.saves[0]?.list.entries.at(-1)).toEqual({
      id: "new",
      providerId: "cli-account-claude",
      modelId: "sonnet",
    });
  });

  it("saves the return-to-top toggle once", async () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client });
    await controller.load();
    controller.setReturnToTop(false);
    await tick();
    expect(client.saves[0]?.list.returnToTopWhenReset).toBe(false);
    controller.setReturnToTop(false);
    await tick();
    expect(client.saves).toHaveLength(1);
  });

  it("applies a drag order and ignores one that is not a permutation", async () => {
    const controller = createRoutingController({ client: createFakeClient({}) });
    await controller.load();
    controller.reorder(["c", "a"]);
    controller.reorder(["c", "c", "a"]);
    expect(ids(controller)).toEqual(["a", "b", "c"]);
    controller.reorder(["c", "a", "b"]);
    await tick();
    expect(ids(controller)).toEqual(["c", "a", "b"]);
  });

  it("ignores late responses after close", async () => {
    const client = createFakeClient({ manualSave: true });
    const controller = createRoutingController({ client });
    await controller.load();
    controller.move("a", 1);
    controller.close();
    client.releaseSave();
    await tick();
    expect(client.saves).toHaveLength(1);
    expect(ids(controller)).toEqual(["b", "a", "c"]);
    expect(controller.getState().snapshot?.revision).toBe("r1");
  });

  it("does not edit before the list has loaded", () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client });
    controller.move("a", 1);
    controller.setReturnToTop(false);
    expect(client.saves).toHaveLength(0);
  });

  it("records the owner's consent for a new service once the host reports its id", async () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client, createId: () => "ds" });
    await controller.load();
    controller.addEntry(
      { providerId: "direct-key-deepseek", modelId: "chat" },
      { allowService: true },
    );
    await tick();
    await tick();
    expect(client.saves).toHaveLength(2);
    expect(client.saves[0]?.list.allowedServices).toBeUndefined();
    expect(client.saves[1]?.list.allowedServices).toEqual(["deepseek"]);
    expect(controller.getState().allowedServices).toEqual(["deepseek"]);
  });

  it("does not allow a service when the owner did not accept the disclosure", async () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client });
    await controller.load();
    controller.addEntry({ providerId: "direct-key-deepseek", modelId: "chat" });
    await tick();
    await tick();
    expect(client.saves).toHaveLength(1);
    expect(controller.getState().allowedServices).toEqual([]);
  });

  it("drops consent when the last entry of a service is removed", async () => {
    const client = createFakeClient({
      snapshot: makeSnapshot({
        entries: [
          { id: "a", providerId: "direct-key-work", modelId: "gpt-5" },
          { id: "d", providerId: "direct-key-deepseek", modelId: "chat" },
        ],
        allowedServices: ["deepseek"],
      }),
    });
    const controller = createRoutingController({ client });
    await controller.load();
    controller.removeEntry("d");
    await tick();
    expect(client.saves[0]?.list.allowedServices).toEqual([]);
    expect(controller.getState().allowedServices).toEqual([]);
  });

  it("keeps consent while another entry of that service remains", async () => {
    const client = createFakeClient({
      snapshot: makeSnapshot({
        entries: [
          { id: "d", providerId: "direct-key-deepseek", modelId: "chat" },
          { id: "a", providerId: "direct-key-work", modelId: "gpt-5" },
        ],
        allowedServices: ["deepseek"],
      }),
    });
    const controller = createRoutingController({ client });
    await controller.load();
    controller.removeEntry("a");
    await tick();
    expect(client.saves[0]?.list.allowedServices).toEqual(["deepseek"]);
  });

  it("saves the separate-account attestation on the entry", async () => {
    const client = createFakeClient({});
    const controller = createRoutingController({ client, createId: () => "home" });
    await controller.load();
    controller.addEntry({ providerId: "direct-key-home", modelId: "gpt-5", separateAccount: true });
    await tick();
    expect(client.saves[0]?.list.entries.at(-1)).toMatchObject({
      id: "home",
      separateAccount: true,
    });
  });
});

describe("routing host usage adapter", () => {
  const usage = [{ entryId: "a", providerId: "key", status: "available" as const }];

  function daemon(
    response: Awaited<ReturnType<AmbleRoutingDaemonClient["getAmbleRoutingUsage"]>>,
  ): AmbleRoutingDaemonClient {
    return {
      async getAmbleRoutingList() {
        return { list: makeSnapshot(), error: null };
      },
      async saveAmbleRoutingList() {
        return { list: makeSnapshot(), error: null };
      },
      async getAmbleRoutingUsage() {
        return response;
      },
    };
  }

  it("preserves the active entry reported by the host", async () => {
    const client = createHostAmbleRoutingClient(
      daemon({ entries: usage, activeEntryId: "a", error: null }),
    );
    expect(await client.getUsage()).toEqual({ entries: usage, activeEntryId: "a" });
  });

  it("accepts a previous host's usage response without an active entry", async () => {
    const client = createHostAmbleRoutingClient(daemon({ entries: usage, error: null }));
    expect(await client.getUsage()).toEqual({ entries: usage, activeEntryId: undefined });
  });

  it("retains permission denial instead of reporting empty usage", async () => {
    const client = createHostAmbleRoutingClient(
      daemon({ error: { code: "permission_denied", message: "Denied" } }),
    );
    await expect(client.getUsage()).rejects.toMatchObject({ kind: "denied" });
  });

  it("reloads after a timed-out save instead of claiming it was not saved", async () => {
    let timeout = true;
    const client = createFakeClient({
      saveError: () => {
        if (!timeout) return null;
        timeout = false;
        return new AmbleRoutingError("unknown", "timed out", "DAEMON_REQUEST_TIMEOUT");
      },
    });
    const controller = createRoutingController({ client });
    await controller.load();
    controller.move("a", 1);
    await tick();
    await tick();
    expect(controller.getState().saveError).toBe("unknown");
    expect(controller.getState().saveCode).toBe("DAEMON_REQUEST_TIMEOUT");
    expect(controller.getState().load.phase).toBe("loaded");
  });

  it("falls back to a retryable load error when the conflict reload also fails", async () => {
    let loads = 0;
    const base = createFakeClient({
      saveError: () =>
        new AmbleRoutingError("conflict", "changed", "AMBLE_ROUTING_REVISION_CONFLICT"),
    });
    const client = {
      ...base,
      async getList() {
        loads += 1;
        if (loads > 1) throw new AmbleRoutingError("offline");
        return base.getList();
      },
    };
    const controller = createRoutingController({ client });
    await controller.load();
    controller.move("a", 1);
    await tick();
    await tick();
    expect(controller.getState().load).toMatchObject({ phase: "error", kind: "offline" });
    expect(controller.getState().saveError).toBeNull();
  });

  it("says the entry was saved when only the consent follow-up fails", async () => {
    let calls = 0;
    const client = createFakeClient({
      saveError: () => {
        calls += 1;
        return calls === 2
          ? new AmbleRoutingError("failed", "no", "AMBLE_ROUTING_SAVE_FAILED")
          : null;
      },
    });
    const controller = createRoutingController({ client, createId: () => "ds" });
    await controller.load();
    controller.addEntry(
      { providerId: "direct-key-deepseek", modelId: "chat" },
      { allowService: true },
    );
    await tick();
    await tick();
    expect(controller.getState().saveError).toBe("consent");
    expect(controller.getState().saveCode).toBe("AMBLE_ROUTING_SAVE_FAILED");
    expect(controller.getState().entries.map((entry) => entry.id)).toContain("ds");
  });

  it("keeps the host's code and message on a failed load", async () => {
    const controller = createRoutingController({
      client: createFakeClient({
        loadError: new AmbleRoutingError("failed", "list unreadable", "AMBLE_ROUTING_UNAVAILABLE"),
      }),
    });
    await controller.load();
    expect(controller.getState().load).toEqual({
      phase: "error",
      kind: "failed",
      code: "AMBLE_ROUTING_UNAVAILABLE",
      message: "list unreadable",
    });
  });

  it("reads the host's quarantine diagnostic and shows an empty list", async () => {
    const snapshot = {
      ...makeSnapshot({ entries: [], connections: [] }),
      diagnostic: { code: "AMBLE_ROUTING_LIST_QUARANTINED", message: "Moved aside." },
    };
    const controller = createRoutingController({ client: createFakeClient({ snapshot }) });
    await controller.load();
    expect(controller.getState().diagnostic).toEqual({
      code: "AMBLE_ROUTING_LIST_QUARANTINED",
      message: "Moved aside.",
    });
    expect(controller.getState().entries).toEqual([]);
    expect(controller.getState().load.phase).toBe("loaded");
  });

  it("has no diagnostic for an ordinary list or a malformed field", async () => {
    const odd = { ...makeSnapshot(), diagnostic: "oops" };
    const controller = createRoutingController({
      client: createFakeClient({ snapshot: odd as never }),
    });
    await controller.load();
    expect(controller.getState().diagnostic).toBeNull();
  });
});
