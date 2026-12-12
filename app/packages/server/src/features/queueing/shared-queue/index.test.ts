import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { SharedPendingQueue } from "./index.js";
import { sharedQueueKey, SharedQueueStaging } from "./staging.js";
import { SharedQueuePersistence } from "./persistence.js";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

function createStaging() {
  const root = mkdtempSync(join(tmpdir(), "shared-queue-staging-"));
  const staging = new SharedQueueStaging({ rootDirectory: join(root, randomUUID()) });
  return { staging, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function publish(queue: SharedPendingQueue, attachmentCount = 0) {
  queue.publish({
    sourceId: "phone",
    sourceLabel: "Phone",
    notificationSource: { principalId: "owner", clientId: "phone" },
    agentId: "agent",
    workspaceId: "workspace",
    agentLabel: "Conversation",
    items: [{ id: "message", text: "do the work", attachmentCount }],
  });
}

describe("SharedPendingQueue", () => {
  test("a republished publisher order is the order the host sends offline", async () => {
    const sent: string[] = [];
    const dispatch = vi.fn(async (entry: { id: string }) => {
      sent.push(entry.id);
      return true;
    });
    const queue = new SharedPendingQueue(undefined, dispatch);
    const publishItems = (sourceId: string, ids: string[]) =>
      queue.publish({
        sourceId,
        sourceLabel: sourceId,
        notificationSource: { principalId: "owner", clientId: sourceId },
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: ids.map((id) => ({ id, text: id, attachmentCount: 0 })),
        mode: "merge",
      });
    try {
      publishItems("phone", ["a", "b"]);
      publishItems("tablet", ["other"]);
      const reordered = publishItems("phone", ["b", "a", "c"]);
      // The other device keeps its place between the two this one swapped.
      expect(reordered.entries.map((entry) => entry.id)).toEqual(["b", "a", "other", "c"]);
      queue.removeSource("phone");
      await vi.waitFor(() => expect(sent).toEqual(["b"]));
    } finally {
      queue.close();
    }
  });

  test("composer drafts survive disconnect and restart without dispatch, then requeue in place", async () => {
    const root = mkdtempSync(join(tmpdir(), "queue-composer-hold-"));
    const persisted = new SharedQueuePersistence(join(root, "queue.json"));
    const dispatch = vi.fn().mockResolvedValue(true);
    let clock = 1791468000000;
    const queue = new SharedPendingQueue(() => clock, dispatch, undefined, persisted);
    let restored: SharedPendingQueue | undefined;
    try {
      publish(queue);
      const held = queue.edit({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        expectedText: "do the work",
        text: "do the work",
        holdForEditing: true,
        editorLabel: "Laptop\n\u007f",
      }).entries[0];
      expect(held).toMatchObject({
        sourceLabel: "Phone",
        order: 1,
        heldForEditing: true,
        editedBy: { deviceLabel: "Laptop", timestamp: clock },
      });
      queue.removeSource("phone");
      await Promise.resolve();
      expect(dispatch).not.toHaveBeenCalled();
      publish(queue);
      expect(queue.snapshot().entries).toHaveLength(1);
      queue.close();
      restored = new SharedPendingQueue(() => clock, dispatch, undefined, persisted);
      restored.removeSource("phone");
      await Promise.resolve();
      expect(dispatch).not.toHaveBeenCalled();
      clock += 1000;
      const queued = restored.edit({
        sourceId: held.sourceId,
        agentId: "agent",
        itemId: held.id,
        expectedText: held.text,
        text: "revised",
        holdForEditing: false,
        editorLabel: "Desktop",
      }).entries[0];
      expect(queued).toMatchObject({
        sourceLabel: "Phone",
        order: held.order,
        text: "revised",
        heldForEditing: false,
        editedBy: { deviceLabel: "Desktop", timestamp: clock },
      });
      restored.removeSource("phone");
      await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
    } finally {
      queue.close();
      restored?.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
  test("discarding a held attached request releases bytes and keeps it retired", async () => {
    const { staging, cleanup } = createStaging();
    const queue = new SharedPendingQueue(Date.now, undefined, staging);
    try {
      publish(queue, 1);
      await queue.stage({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        text: "do the work",
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
      const held = queue.edit({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        expectedText: "do the work",
        text: "do the work",
        holdForEditing: true,
        editorLabel: "Laptop",
      }).entries[0];
      expect(
        await queue.readImage({
          sourceId: held.sourceId,
          agentId: "agent",
          itemId: held.id,
          imageIndex: 0,
        }),
      ).toMatchObject({ data: PNG_1X1 });
      queue.cancel({ sourceId: held.sourceId, agentId: "agent", itemId: held.id });
      publish(queue, 1);
      expect(queue.snapshot().entries).toEqual([]);
      await vi.waitFor(() =>
        expect(
          staging.has(sharedQueueKey({ sourceId: "phone", agentId: "agent", id: "message" })),
        ).toBe(false),
      );
    } finally {
      queue.close();
      cleanup();
    }
  });
  const selected = {
    sourceId: "phone",
    agentId: "agent",
    itemId: "message",
    expectedText: "do the work",
  };
  test("explicit send selects one online request and retires it against republication", async () => {
    const queue = new SharedPendingQueue();
    const dispatch = vi.fn().mockResolvedValue(true);
    try {
      publish(queue);
      await queue.send(selected, dispatch);
      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ id: "message", online: true }),
        expect.objectContaining({ clientId: "phone", queued: true }),
        null,
      );
      publish(queue);
      expect(queue.snapshot().entries).toEqual([]);
      expect(queue.snapshot().retired).toContainEqual({
        sourceId: "phone",
        agentId: "agent",
        id: "message",
      });
    } finally {
      queue.close();
    }
  });
  test("explicit send keeps failed requests and rejects stale text and unstaged attachments", async () => {
    const queue = new SharedPendingQueue();
    const dispatch = vi.fn().mockRejectedValue(new Error("failed"));
    try {
      publish(queue);
      await expect(queue.send({ ...selected, expectedText: "stale" }, dispatch)).rejects.toThrow(
        "SHARED_QUEUE_ITEM_CHANGED",
      );
      expect(dispatch).not.toHaveBeenCalled();
      await expect(queue.send(selected, dispatch)).rejects.toThrow("failed");
      expect(queue.snapshot().entries[0].text).toBe("do the work");
      expect(queue.snapshot().retired).toEqual([]);
      publish(queue, 1);
      dispatch.mockClear();
      await expect(queue.send(selected, dispatch)).rejects.toThrow(
        "SHARED_QUEUE_ATTACHMENTS_PENDING",
      );
      expect(dispatch).not.toHaveBeenCalled();
    } finally {
      queue.close();
    }
  });
  test("a selected send owns dispatch across duplicate taps, edit, cancel and disconnect", async () => {
    let accept!: (value: boolean) => void;
    const dispatch = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          accept = resolve;
        }),
    );
    const queue = new SharedPendingQueue(Date.now, dispatch);
    try {
      publish(queue);
      const sending = queue.send(selected, dispatch);
      await expect(queue.send(selected, dispatch)).rejects.toThrow("SHARED_QUEUE_ITEM_CHANGED");
      expect(() => queue.cancel(selected)).toThrow("SHARED_QUEUE_ITEM_CHANGED");
      expect(() => queue.edit({ ...selected, text: "changed" })).toThrow(
        "SHARED_QUEUE_ITEM_CHANGED",
      );
      queue.removeSource("phone");
      expect(dispatch).toHaveBeenCalledTimes(1);
      accept(true);
      await sending;
      expect(queue.snapshot().entries).toEqual([]);
    } finally {
      queue.close();
    }
  });
  test("a selected send blocks an offline sibling for the same conversation until acceptance", async () => {
    let accept!: (value: boolean) => void;
    const dispatch = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          accept = resolve;
        }),
    );
    const queue = new SharedPendingQueue(Date.now, dispatch);
    try {
      queue.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [
          { id: "message", text: "do the work", attachmentCount: 0 },
          { id: "sibling", text: "next", attachmentCount: 0 },
        ],
      });
      const sending = queue.send(selected, dispatch);
      queue.removeSource("phone");
      await expect(
        queue.send({ ...selected, itemId: "sibling", expectedText: "next" }, dispatch),
      ).rejects.toThrow("SHARED_QUEUE_ITEM_CHANGED");
      expect(dispatch).toHaveBeenCalledTimes(1);
      accept(true);
      await sending;
      expect(queue.snapshot().entries).toEqual([expect.objectContaining({ id: "sibling" })]);
    } finally {
      queue.close();
    }
  });
  test("selected send retains host-staged attachments through failure and delivers them on retry", async () => {
    const { staging, cleanup } = createStaging();
    const queue = new SharedPendingQueue(Date.now, undefined, staging);
    const dispatch = vi.fn().mockRejectedValueOnce(new Error("denied")).mockResolvedValueOnce(true);
    try {
      publish(queue, 1);
      await queue.stage({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        text: "do the work",
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
      await expect(queue.send(selected, dispatch)).rejects.toThrow("denied");
      expect(await queue.readImage({ ...selected, imageIndex: 0 })).toMatchObject({
        data: PNG_1X1,
      });
      await queue.send(selected, dispatch);
      expect(dispatch.mock.calls[1][2]).toMatchObject({
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
      expect(queue.snapshot().entries).toEqual([]);
    } finally {
      queue.close();
      cleanup();
    }
  });
  test("keeps a preview's staged bytes while the same entry is restaged", async () => {
    const { staging, cleanup } = createStaging();
    const key = sharedQueueKey({ sourceId: "phone", agentId: "agent", id: "message" });
    await staging.initialize();
    await staging.stage(key, {
      text: "before edit",
      images: [{ data: PNG_1X1, mimeType: "image/png" }],
    });
    const reader = staging as unknown as {
      readImageBytes: (path: string, image: unknown) => Promise<Buffer>;
    };
    const originalRead = reader.readImageBytes.bind(staging);
    let signalRead!: () => void;
    const readStarted = new Promise<void>((resolve) => {
      signalRead = resolve;
    });
    let resumeRead!: () => void;
    const readGate = new Promise<void>((resolve) => {
      resumeRead = resolve;
    });
    vi.spyOn(reader, "readImageBytes").mockImplementation(async (path, image) => {
      signalRead();
      await readGate;
      return originalRead(path, image);
    });
    try {
      const preview = staging.read(key);
      await readStarted; // The old manifest is already selected.
      const restage = staging.stage(key, {
        text: "after edit",
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
      expect(
        await Promise.race([
          restage.then(() => "completed"),
          new Promise<string>((resolve) => setTimeout(() => resolve("waiting"), 50)),
        ]),
      ).toBe("waiting");
      resumeRead();
      expect((await preview)?.text).toBe("before edit");
      await restage;
      expect(staging.has(key)).toBe(true);
      expect((await staging.read(key))?.text).toBe("after edit");
    } finally {
      resumeRead();
      staging.dispose();
      cleanup();
    }
  });

  test("retains an offline device's queued attachments across restart and another device's merge", async () => {
    const root = mkdtempSync(join(tmpdir(), "shared-queue-durable-"));
    const stagePath = join(root, "staging");
    const persistence = new SharedQueuePersistence(join(root, "queue.json"));
    const key = sharedQueueKey({ sourceId: "phone", agentId: "agent", id: "first" });
    const staging = new SharedQueueStaging({ rootDirectory: stagePath });
    await staging.initialize();
    const first = new SharedPendingQueue(
      Date.now,
      vi.fn().mockResolvedValue(false),
      staging,
      persistence,
    );
    try {
      first.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [{ id: "first", text: "first request", attachmentCount: 1 }],
        mode: "merge",
      });
      await first.stage({
        sourceId: "phone",
        agentId: "agent",
        itemId: "first",
        text: "first request",
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
      first.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [{ id: "first", text: "first request", attachmentCount: 1 }],
        mode: "merge",
      });
      expect(first.snapshot().entries[0].attachmentLabels).toEqual([
        { kind: "image", label: "Image 1", imageIndex: 0 },
      ]);
      first.removeSource("phone");
    } finally {
      first.close();
    }
    const restoredStaging = new SharedQueueStaging({ rootDirectory: stagePath });
    await restoredStaging.initialize();
    const restored = new SharedPendingQueue(
      Date.now,
      vi.fn().mockResolvedValue(false),
      restoredStaging,
      persistence,
    );
    try {
      expect(restoredStaging.has(key)).toBe(true);
      expect(restored.snapshot().entries).toEqual([
        expect.objectContaining({ id: "first", sourceId: "phone", online: false, staged: true }),
      ]);
      restored.publish({
        sourceId: "laptop",
        sourceLabel: "Laptop",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [{ id: "second", text: "second request", attachmentCount: 0 }],
        mode: "merge",
      });
      // An incomplete reconnect projection cannot delete the host's earlier item.
      restored.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [],
        mode: "merge",
      });
      expect(restored.snapshot().entries.map((entry) => [entry.sourceId, entry.id])).toEqual([
        ["phone", "first"],
        ["laptop", "second"],
      ]);
      expect((await restoredStaging.read(key))?.images).toEqual([
        { data: PNG_1X1, mimeType: "image/png" },
      ]);
      restored.cancel({ sourceId: "phone", agentId: "agent", itemId: "first" });
      await vi.waitFor(() => expect(restoredStaging.has(key)).toBe(false));
      expect(restored.snapshot().entries.map((entry) => entry.id)).toEqual(["second"]);
    } finally {
      restored.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
  test("rejects damaged staged bytes without deleting the queued request", async () => {
    const root = mkdtempSync(join(tmpdir(), "queue-corrupt-stage-"));
    const stagePath = join(root, "staging");
    const persistence = new SharedQueuePersistence(join(root, "queue.json"));
    const key = sharedQueueKey({ sourceId: "phone", agentId: "agent", id: "first" });
    const staging = new SharedQueueStaging({ rootDirectory: stagePath });
    await staging.initialize();
    const first = new SharedPendingQueue(
      Date.now,
      vi.fn().mockResolvedValue(false),
      staging,
      persistence,
    );
    try {
      first.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [{ id: "first", text: "saved", attachmentCount: 1 }],
      });
      await first.stage({
        sourceId: "phone",
        agentId: "agent",
        itemId: "first",
        text: "saved",
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
    } finally {
      first.close();
    }
    const image = readdirSync(join(stagePath, key)).find((name) => name.startsWith("image-"));
    expect(image).toBeDefined();
    writeFileSync(join(stagePath, key, image!), "damaged");
    const restoredStaging = new SharedQueueStaging({ rootDirectory: stagePath });
    await restoredStaging.initialize(new Set([key]));
    const restored = new SharedPendingQueue(
      Date.now,
      vi.fn().mockResolvedValue(false),
      restoredStaging,
      persistence,
    );
    try {
      expect(restoredStaging.has(key)).toBe(false);
      restored.reconcileStaging();
      expect(restored.snapshot().entries).toEqual([
        expect.objectContaining({ id: "first", text: "saved", attachmentCount: 1, online: false }),
      ]);
      expect(restored.snapshot().entries[0].staged).toBeUndefined();
    } finally {
      restored.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
  test("preserves device names without creating separate numbered queue labels", () => {
    const queue = new SharedPendingQueue();
    try {
      for (const sourceId of ["mac-one", "mac-two"])
        queue.publish({
          sourceId,
          sourceLabel: "Robinsons-Macbook-Air",
          agentId: "agent",
          workspaceId: "workspace",
          agentLabel: "Conversation",
          items: [{ id: "same-id", text: "request", attachmentCount: 0 }],
        });
      expect(queue.snapshot().entries.map((entry) => entry.sourceLabel)).toEqual([
        "Robinsons-Macbook-Air",
        "Robinsons-Macbook-Air",
      ]);
      expect(
        queue.cancel({ sourceId: "mac-one", agentId: "agent", itemId: "same-id" }).entries,
      ).toEqual([expect.objectContaining({ sourceId: "mac-two" })]);
    } finally {
      queue.close();
    }
  });

  test("updates one sender's retained rows after its rename without changing another sender", () => {
    const queue = new SharedPendingQueue();
    const send = (sourceId: string, sourceLabel: string, agentId: string) =>
      queue.publish({
        sourceId,
        sourceLabel,
        agentId,
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [{ id: "message", text: "pending", attachmentCount: 0 }],
      });
    try {
      send("pc", "Desktop", "agent-one");
      send("phone", "Phone", "agent-one");
      queue.removeSource("pc");
      expect(queue.snapshot().entries.find((entry) => entry.sourceId === "pc")).toMatchObject({
        sourceLabel: "Desktop",
        online: false,
      });
      send("pc", "Robinson's PC", "agent-two");
      expect(queue.snapshot().entries.map((entry) => [entry.sourceId, entry.sourceLabel])).toEqual([
        ["pc", "Robinson's PC"],
        ["phone", "Phone"],
        ["pc", "Robinson's PC"],
      ]);
    } finally {
      queue.close();
    }
  });

  test("keeps a disconnected phone's text and lets the host dispatch it", async () => {
    const dispatch = vi.fn().mockResolvedValue(true);
    const queue = new SharedPendingQueue(Date.now, dispatch);
    try {
      publish(queue);
      queue.removeSource("phone");
      await vi.waitFor(() => expect(dispatch).toHaveBeenCalledOnce());
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ text: "do the work" }),
        {
          principalId: "owner",
          clientId: "phone",
          queued: true,
        },
        null,
      );
      expect(queue.snapshot().entries).toEqual([]);
    } finally {
      queue.close();
    }
  });

  test("keeps attachment requests for their originating client", async () => {
    const dispatch = vi.fn().mockResolvedValue(true);
    const queue = new SharedPendingQueue(Date.now, dispatch);
    try {
      publish(queue, 1);
      queue.removeSource("phone");
      await Promise.resolve();
      expect(dispatch).not.toHaveBeenCalled();
      expect(queue.snapshot().entries).toEqual([
        expect.objectContaining({ id: "message", online: false, attachmentCount: 1 }),
      ]);
    } finally {
      queue.close();
    }
  });

  test("allows a developer to cancel another source's request", () => {
    const queue = new SharedPendingQueue();
    try {
      publish(queue);
      expect(
        queue.cancel({ sourceId: "phone", agentId: "agent", itemId: "message" }).entries,
      ).toEqual([]);
    } finally {
      queue.close();
    }
  });

  test("dispatches a staged attachment once its client is gone", async () => {
    const { staging, cleanup } = createStaging();
    const dispatch = vi.fn().mockResolvedValue(true);
    const queue = new SharedPendingQueue(Date.now, dispatch, staging);
    try {
      await staging.initialize();
      publish(queue, 1);
      await queue.stage({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        text: "do the work",
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
      expect(queue.snapshot().entries[0]).toMatchObject({ staged: true, attachmentCount: 1 });
      queue.removeSource("phone");
      await vi.waitFor(() => expect(dispatch).toHaveBeenCalledOnce());
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ id: "message" }),
        expect.objectContaining({ queued: true }),
        expect.objectContaining({
          text: "do the work",
          images: [{ data: PNG_1X1, mimeType: "image/png" }],
        }),
      );
      expect(queue.snapshot().entries).toEqual([]);
    } finally {
      queue.close();
      cleanup();
    }
  });

  test("cancel releases staged attachment bytes", async () => {
    const { staging, cleanup } = createStaging();
    const queue = new SharedPendingQueue(Date.now, vi.fn().mockResolvedValue(true), staging);
    const key = sharedQueueKey({ sourceId: "phone", agentId: "agent", id: "message" });
    try {
      await staging.initialize();
      publish(queue, 1);
      await queue.stage({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        text: "do the work",
      });
      expect(staging.has(key)).toBe(true);
      queue.cancel({ sourceId: "phone", agentId: "agent", itemId: "message" });
      await vi.waitFor(() => expect(staging.has(key)).toBe(false));
    } finally {
      queue.close();
      cleanup();
    }
  });

  test("editing staged attachments retires the publisher, preserves bytes and order through repeat edits", async () => {
    const { staging, cleanup } = createStaging();
    const dispatch = vi.fn().mockResolvedValue(true);
    const queue = new SharedPendingQueue(Date.now, dispatch, staging);
    const originalKey = sharedQueueKey({ sourceId: "phone", agentId: "agent", id: "message" });
    try {
      await staging.initialize();
      queue.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [
          { id: "message", text: "original", attachmentCount: 1 },
          { id: "later", text: "later", attachmentCount: 0 },
        ],
      });
      await queue.stage({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        text: "original",
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
      const first = queue.edit({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        expectedText: "original",
        text: "revised",
      });
      expect(first.retired).toContainEqual({ sourceId: "phone", agentId: "agent", id: "message" });
      expect(first.entries[0]).toMatchObject({
        text: "revised",
        attachmentCount: 1,
        staged: true,
        hostOwned: true,
        order: 1,
      });
      expect(staging.has(originalKey)).toBe(true);
      queue.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [
          { id: "message", text: "original", attachmentCount: 1 },
          { id: "later", text: "later", attachmentCount: 0 },
        ],
      });
      expect(queue.snapshot().entries.filter((entry) => entry.text === "original")).toHaveLength(0);
      const replacement = first.entries[0];
      await expect(
        queue.stage({
          sourceId: replacement.sourceId,
          agentId: "agent",
          itemId: replacement.id,
          text: "forged",
        }),
      ).rejects.toThrow("SHARED_QUEUE_ITEM_UNAVAILABLE");
      const second = queue.edit({
        sourceId: replacement.sourceId,
        agentId: "agent",
        itemId: replacement.id,
        expectedText: "revised",
        text: "final",
      });
      expect(second.entries[0].text).toBe("final");
      await expect(
        queue.stage({ sourceId: "phone", agentId: "agent", itemId: "message", text: "original" }),
      ).rejects.toThrow("SHARED_QUEUE_ITEM_UNAVAILABLE");
      queue.removeSource("phone");
      await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(2));
      expect(dispatch.mock.calls.map(([entry]) => entry.text)).toEqual(["final", "later"]);
      expect(dispatch.mock.calls[0][2]).toMatchObject({
        images: [{ data: PNG_1X1, mimeType: "image/png" }],
      });
      await vi.waitFor(() => expect(staging.has(originalKey)).toBe(false));
    } finally {
      queue.close();
      cleanup();
    }
  });

  test("cannot edit unstaged attachments or an item already dispatching", async () => {
    const dispatch = vi.fn(() => new Promise<boolean>(() => {}));
    const queue = new SharedPendingQueue(Date.now, dispatch);
    try {
      publish(queue, 1);
      expect(() =>
        queue.edit({
          sourceId: "phone",
          agentId: "agent",
          itemId: "message",
          expectedText: "do the work",
          text: "new",
        }),
      ).toThrow("SHARED_QUEUE_ATTACHMENTS_UNAVAILABLE");
      queue.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "agent",
        workspaceId: "workspace",
        agentLabel: "Conversation",
        items: [{ id: "message", text: "do the work", attachmentCount: 0 }],
      });
      queue.removeSource("phone");
      await vi.waitFor(() => expect(dispatch).toHaveBeenCalledOnce());
      expect(() =>
        queue.cancel({ sourceId: "phone", agentId: "agent", itemId: "message" }),
      ).toThrow("SHARED_QUEUE_ITEM_CHANGED");
      expect(() =>
        queue.edit({
          sourceId: "phone",
          agentId: "agent",
          itemId: "message",
          expectedText: "do the work",
          text: "new",
        }),
      ).toThrow("SHARED_QUEUE_ITEM_CHANGED");
    } finally {
      queue.close();
    }
  });

  test("stages non-image attachments but refuses images when a review is required", async () => {
    const root = mkdtempSync(join(tmpdir(), "shared-queue-review-"));
    const staging = new SharedQueueStaging({
      rootDirectory: join(root, "staging"),
      reviewRequired: true,
    });
    const key = sharedQueueKey({ sourceId: "phone", agentId: "agent", id: "message" });
    try {
      await staging.initialize();
      expect(staging.available).toBe(true);
      expect(staging.imagesAvailable).toBe(false);
      await staging.stage(key, {
        text: "x",
        attachments: [{ type: "text", mimeType: "text/plain", text: "context" }],
      });
      expect(staging.has(key)).toBe(true);
      await expect(
        staging.stage(key, { text: "x", images: [{ data: PNG_1X1, mimeType: "image/png" }] }),
      ).rejects.toThrow("SHARED_QUEUE_IMAGES_UNAVAILABLE");
    } finally {
      staging.dispose();
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("dispatches a review host's staged non-image attachment after disconnect", async () => {
    const root = mkdtempSync(join(tmpdir(), "shared-queue-review-drain-"));
    const staging = new SharedQueueStaging({
      rootDirectory: join(root, "staging"),
      reviewRequired: true,
    });
    const dispatch = vi.fn().mockResolvedValue(true);
    const queue = new SharedPendingQueue(Date.now, dispatch, staging);
    try {
      await staging.initialize();
      publish(queue, 1);
      await queue.stage({
        sourceId: "phone",
        agentId: "agent",
        itemId: "message",
        text: "do the work",
        attachments: [{ type: "text", mimeType: "text/plain", text: "context" }],
      });
      queue.removeSource("phone");
      await vi.waitFor(() => expect(dispatch).toHaveBeenCalledOnce());
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ id: "message" }),
        expect.objectContaining({ queued: true }),
        expect.objectContaining({
          text: "do the work",
          attachments: [{ type: "text", mimeType: "text/plain", text: "context" }],
        }),
      );
    } finally {
      queue.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
