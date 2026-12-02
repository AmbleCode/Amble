import { describe, expect, it, vi } from "vitest";
import type {
  CloudComputer,
  CloudWorkspaceBridgeRequest,
} from "@getpaseo/protocol/cloud-workspaces";
import { createCloudWorkspacesBridgeClient } from "./client";
import { cloudListedComputers, openCloudComputersModel } from "./model";
import { catalogFixture, computerFixture, listFixture } from "./testing/fixtures";

const GiB = 1024 ** 3;

function computer(id: string, over: Partial<CloudComputer> = {}): CloudComputer {
  return { ...computerFixture, id, name: id, status: "deleted", storageGiB: 10, ...over };
}

/** The control service as it behaves: a purged record keeps its size; only the usage total drops. */
function storageFixture(
  computers: CloudComputer[],
  retainedGiB: number,
  autoCheck: Parameters<typeof openCloudComputersModel>[0]["autoCheck"] = { attempts: 0 },
) {
  function listOf(items: CloudComputer[], gib: number) {
    return {
      computers: items,
      usage: { ...structuredClone(listFixture.usage), storageBytes: gib * GiB },
    };
  }
  let list = listOf(computers, retainedGiB);
  let serial = 0;
  const answers: Array<() => unknown> = [];
  const request = vi.fn(async (input: CloudWorkspaceBridgeRequest): Promise<unknown> => {
    if (input.action === "catalog") return structuredClone(catalogFixture);
    if (input.action === "list") return structuredClone(list);
    if (input.action === "environments") return { environments: [] };
    if (input.action === "github") return { installations: [] };
    return answers.shift()?.() ?? { computer: list.computers[0], operationId: "op-one" };
  });
  const model = openCloudComputersModel({
    client: createCloudWorkspacesBridgeClient({ request }),
    requestId: () => `request-${++serial}`,
    deleteCooldownMs: 1,
    autoCheck,
  });
  const sent = (action: CloudWorkspaceBridgeRequest["action"]) =>
    request.mock.calls.map(([input]) => input).filter((input) => input.action === action);
  return {
    model,
    sent,
    set(items: CloudComputer[], gib: number) {
      list = listOf(items, gib);
    },
    answer(reply: () => unknown) {
      answers.push(reply);
    },
    listed: () => cloudListedComputers(model.getState()).map((item) => item.id),
    async open() {
      model.setActive(true);
      await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
    },
  };
}

/** A stopped computer that has run before, so it certainly holds a disk. */
function stoppedAfterUse(id: string, over: Partial<CloudComputer> = {}): CloudComputer {
  return computer(id, { status: "stopped", lastActiveAt: "2026-10-22T00:00:00Z", ...over });
}

const conflict = () => ({
  error: { code: "CLOUD_WORKSPACE_CONFLICT", message: "Changed", retryable: false },
});

describe("deleted computers and their storage", () => {
  it("hides every deleted computer when the account retains no disk", async () => {
    const f = storageFixture([computer("old"), computer("test", { storageGiB: 1 })], 0);
    await f.open();
    expect(f.listed()).toEqual([]);
    f.model.retire();
  });

  it("keeps a deleted computer whose disk can still exist and hides one too large to", async () => {
    const f = storageFixture(
      [
        computer("live", { status: "running", storageGiB: 20 }),
        computer("kept", { storageGiB: 10 }),
        computer("gone", { storageGiB: 30 }),
      ],
      30,
    );
    await f.open();
    expect(f.listed()).toEqual(["live", "kept"]);
    f.model.retire();
  });

  it("does not count a computer still being created as holding a disk", async () => {
    const f = storageFixture(
      [computer("new", { status: "creating" }), computer("kept", { storageGiB: 10 })],
      10,
    );
    await f.open();
    expect(f.listed()).toEqual(["new", "kept"]);
    f.model.retire();
  });

  it("does not count a stopped computer that never ran, which may have no disk", async () => {
    // "never" was reset after its creation failed before any disk; "kept" holds the only disk.
    const f = storageFixture(
      [
        computer("never", { status: "stopped", storageGiB: 20 }),
        computer("kept", { storageGiB: 20 }),
      ],
      20,
    );
    await f.open();
    expect(f.listed()).toEqual(["never", "kept"]);
    f.model.retire();
  });

  it("hides nothing when the retained total is smaller than the live computers need", async () => {
    const f = storageFixture([stoppedAfterUse("live", { storageGiB: 20 }), computer("old")], 0);
    await f.open();
    expect(f.listed()).toEqual(["live", "old"]);
    f.model.retire();
  });

  it("keeps hidden computers hidden while another computer is changing state", async () => {
    const live = stoppedAfterUse("live", { storageGiB: 20 });
    const f = storageFixture([live, computer("old")], 20);
    await f.open();
    expect(f.listed()).toEqual(["live"]);
    f.set([{ ...live, status: "starting", revision: 2 }, computer("old")], 20);
    await f.model.refresh();
    expect(f.listed()).toEqual(["live"]);
    f.model.retire();
  });

  it("rereads after a refused storage delete and says the storage was already deleted", async () => {
    // Two 10 GiB records and one retained 10 GiB disk: the totals cannot say which one holds it.
    const f = storageFixture([computer("first"), computer("second")], 10);
    await f.open();
    expect(f.listed()).toEqual(["first", "second"]);
    f.answer(conflict);
    await f.model.lifecycle(computer("first"), "delete", { deleteStorage: true });
    expect(f.sent("list")).toHaveLength(2);
    expect(f.model.getState()).toMatchObject({
      error: null,
      notice: { kind: "storage-already-deleted", name: "first" },
    });
    expect(f.listed()).toEqual(["second"]);
    await f.model.refresh();
    expect(f.listed()).toEqual(["second"]);
    f.model.retire();
  });

  it("rereads after a stale refusal, keeps the retained computer and sends the new revision", async () => {
    const f = storageFixture([computer("kept")], 10);
    await f.open();
    f.answer(() => {
      f.set([computer("kept", { revision: 2 })], 10);
      return conflict();
    });
    await f.model.lifecycle(computer("kept"), "delete", { deleteStorage: true });
    expect(f.model.getState()).toMatchObject({ error: "CLOUD_CONFLICT", notice: null });
    expect(f.model.getState().data?.computers[0].revision).toBe(2);
    expect(f.listed()).toEqual(["kept"]);
    await vi.waitFor(() => expect(f.model.getState().deleteLocked).toBe(false));
    await f.model.lifecycle(computer("kept", { revision: 2 }), "delete", { deleteStorage: true });
    expect(f.sent("delete").at(-1)).toMatchObject({
      input: { expectedRevision: 2, deleteStorage: true, confirmDelete: true },
    });
    f.model.retire();
  });

  it("removes a computer once it and its storage are deleted, even when totals stay ambiguous", async () => {
    const first = stoppedAfterUse("first");
    const f = storageFixture([first, computer("second")], 20);
    await f.open();
    f.answer(() => {
      f.set([computer("first", { revision: 2 }), computer("second")], 10);
      return { computer: computer("first", { revision: 2 }), operationId: "op-one" };
    });
    await f.model.lifecycle(first, "delete", { deleteStorage: true });
    expect(f.listed()).toEqual(["second"]);
    expect(f.model.getState().notice).toEqual({ kind: "storage-deleted", name: "first" });
    f.model.retire();
  });

  it("removes a computer when a storage delete that was still running finishes", async () => {
    const first = stoppedAfterUse("first");
    const f = storageFixture([first, computer("second")], 20);
    await f.open();
    f.answer(() => {
      const pending = computer("first", { status: "unknown", revision: 2 });
      f.set([pending, computer("second")], 20);
      return { computer: pending, operationId: "op-one" };
    });
    await f.model.lifecycle(first, "delete", { deleteStorage: true });
    expect(f.listed()).toEqual(["first", "second"]);
    f.set([computer("first", { revision: 3 }), computer("second")], 10);
    await f.model.refresh();
    expect(f.listed()).toEqual(["second"]);
    expect(f.model.getState().notice).toEqual({ kind: "storage-deleted", name: "first" });
    f.model.retire();
  });

  it("says retained storage was deleted when the totals show it", async () => {
    const f = storageFixture([computer("kept")], 10);
    await f.open();
    f.answer(() => {
      f.set([computer("kept", { revision: 2 })], 0);
      return { computer: computer("kept", { revision: 2 }), operationId: "op-one" };
    });
    await f.model.lifecycle(computer("kept"), "delete", { deleteStorage: true });
    expect(f.listed()).toEqual([]);
    expect(f.model.getState().notice).toEqual({ kind: "storage-deleted", name: "kept" });
    f.model.retire();
  });

  it("lets a second delete decide when totals cannot show which disk went", async () => {
    const f = storageFixture([computer("first"), computer("second")], 20);
    await f.open();
    const deleted = computer("first", { revision: 2 });
    f.answer(() => {
      f.set([deleted, computer("second")], 10);
      return { computer: deleted, operationId: "op-one" };
    });
    await f.model.lifecycle(computer("first"), "delete", { deleteStorage: true });
    expect(f.listed()).toEqual(["first", "second"]);
    expect(f.model.getState().notice).toBeNull();
    await vi.waitFor(() => expect(f.model.getState().deleteLocked).toBe(false));
    f.answer(conflict);
    await f.model.lifecycle(deleted, "delete", { deleteStorage: true });
    expect(f.listed()).toEqual(["second"]);
    expect(f.model.getState().notice).toEqual({
      kind: "storage-already-deleted",
      name: "first",
    });
    f.model.retire();
  });

  it("keeps a disk listed when a retried delete answers for a request the service rejected", async () => {
    // The first reply is lost. The service had rejected it, so the record is "deleted" as before.
    const f = storageFixture([computer("kept")], 10);
    await f.open();
    f.answer(() => {
      f.set([computer("kept", { revision: 3 })], 10);
      throw new Error("disconnected after dispatch");
    });
    await f.model.lifecycle(computer("kept"), "delete", { deleteStorage: true });
    f.answer(() => ({ computer: computer("kept", { revision: 3 }), operationId: "op-one" }));
    await f.model.recoverUnknown();
    expect(f.sent("delete")).toHaveLength(2);
    expect(f.listed()).toEqual(["kept"]);
    expect(f.model.getState().notice).toBeNull();
    f.model.retire();
  });

  it("keeps a computer deleted without its storage listed", async () => {
    const live = stoppedAfterUse("live");
    const f = storageFixture([live], 10);
    await f.open();
    f.answer(() => {
      const kept = computer("live", { revision: 2 });
      f.set([kept], 10);
      return { computer: kept, operationId: "op-one" };
    });
    await f.model.lifecycle(live, "delete");
    expect(f.listed()).toEqual(["live"]);
    expect(f.model.getState().notice).toBeNull();
    f.model.retire();
  });

  it("rereads after a background check is refused as stale and checks the new revision", async () => {
    const stuck = computer("stuck", { status: "unknown" });
    const f = storageFixture([stuck], 10, { baseMs: 1, maxMs: 2, attempts: 3, random: () => 0 });
    f.answer(() => {
      f.set([{ ...stuck, revision: 2 }], 10);
      return conflict();
    });
    f.answer(() => {
      f.set([computer("stuck", { revision: 3 })], 0);
      return { computer: computer("stuck", { revision: 3 }), operationId: "op-one" };
    });
    f.model.setActive(true);
    await vi.waitFor(() => expect(f.sent("reconcile")).toHaveLength(2));
    expect(f.sent("reconcile")[1]).toMatchObject({ input: { expectedRevision: 2 } });
    await vi.waitFor(() => expect(f.listed()).toEqual([]));
    expect(f.model.getState().error).toBeNull();
    f.model.retire();
  });

  it("drops an unknown operation the service refuses, so nothing stays locked", async () => {
    const live = computer("live", { status: "stopped" });
    const f = storageFixture([live], 10);
    await f.open();
    f.answer(() => {
      throw new Error("disconnected after dispatch");
    });
    await f.model.lifecycle(live, "start");
    expect(f.model.getState().unknown).not.toBeNull();
    f.set([computer("live", { revision: 2 })], 0);
    f.answer(conflict);
    await f.model.recoverUnknown();
    expect(f.model.getState()).toMatchObject({ unknown: null, error: "CLOUD_CONFLICT" });
    expect(f.listed()).toEqual([]);
    f.model.retire();
  });
});
