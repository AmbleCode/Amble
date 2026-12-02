import { describe, expect, it, vi } from "vitest";
import type { PendingPermission } from "@/types/shared";
import { createPendingInputModel } from "../model";
import {
  createPendingDraftPersistence,
  PENDING_DRAFT_MAX_BYTES,
  PENDING_DRAFT_MAX_RECORDS,
  PENDING_DRAFT_TTL_MS,
  type PendingDraftStorage,
} from "./persistence";

const permission: PendingPermission = {
  key: "agent:request",
  agentId: "agent",
  request: {
    id: "request",
    provider: "claude",
    kind: "question",
    name: "AskUserQuestion",
    input: {
      questions: [
        {
          header: "Approach",
          question: "Which approach?",
          options: [{ label: "A" }, { label: "B" }],
          multiSelect: true,
          allowOther: true,
        },
      ],
    },
  },
};

function memoryStorage() {
  let raw: string | null = null;
  return {
    getItem: async () => raw,
    setItem: async (_key: string, value: string) => {
      raw = value;
    },
    removeItem: async () => {
      raw = null;
    },
    raw: () => raw,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function delayedRead(storage: PendingDraftStorage) {
  const read = deferred<string | null>();
  let first = true;
  return {
    read,
    storage: {
      ...storage,
      getItem: (key: string) => {
        if (!first) return storage.getItem(key);
        first = false;
        return read.promise;
      },
    },
  };
}

async function seed(storage = memoryStorage(), entries = [binding()]) {
  const journal = createPendingDraftPersistence(storage);
  for (const host of new Set(entries.map((entry) => entry.serverId)))
    journal.reconcile(
      host,
      entries.find((entry) => entry.serverId === host)!.scope,
      entries.filter((entry) => entry.serverId === host),
    );
  await journal.ready;
  entries.forEach((entry, index) => entry.model.update({ otherTexts: { 0: `Answer ${index}` } }));
  await journal.flush();
  journal.dispose();
  return storage;
}

function rows(storage: ReturnType<typeof memoryStorage>) {
  return JSON.parse(storage.raw()!).records as unknown[];
}

function binding(model = createPendingInputModel(), scope = "account:local") {
  return { serverId: "host", scope, permission, model };
}

describe("pending question restart recovery", () => {
  it("restores text and selections only after a live canonical request is reconciled, without replay", async () => {
    const storage = memoryStorage();
    const first = createPendingDraftPersistence(storage);
    const original = binding();
    first.reconcile("host", original.scope, [original]);
    await first.ready;
    original.model.update({ otherTexts: { 0: "Unsent answer" }, selections: { 0: new Set([1]) } });
    await first.flush();
    first.dispose();
    const restarted = createPendingDraftPersistence(storage);
    const recovered = binding();
    await restarted.ready;
    expect(recovered.model.getState().otherTexts).toEqual({});
    restarted.reconcile("host", recovered.scope, [recovered]);
    expect(recovered.model.getState()).toMatchObject({
      otherTexts: { 0: "Unsent answer" },
      response: "idle",
    });
    expect(recovered.model.getState().selections[0]).toEqual(new Set([1]));
    expect(storage.raw()).not.toMatch(/response|awaiting-host|AskUserQuestion|Which approach/);
    restarted.dispose();
  });

  it.each(["host", "agent", "request", "content", "scope"])(
    "isolates a changed %s identity",
    async (changed) => {
      const storage = await seed();
      const next = binding();
      if (changed === "host") next.serverId = "other-host";
      if (changed === "agent") next.permission = { ...permission, agentId: "other-agent" };
      if (changed === "request")
        next.permission = { ...permission, request: { ...permission.request, id: "new-request" } };
      if (changed === "content")
        next.permission = {
          ...permission,
          request: {
            ...permission.request,
            input: { questions: [{ question: "A replacement question" }] },
          },
        };
      if (changed === "scope") next.scope = "new-account-or-pairing";
      const journal = createPendingDraftPersistence(storage);
      journal.reconcile(next.serverId, next.scope, [next]);
      await journal.flush();
      expect(next.model.getState().otherTexts).toEqual({});
      journal.dispose();
    },
  );

  it("retiring A during a delayed startup read preserves B's recoverable answer", async () => {
    const a = binding();
    const b = { ...binding(), serverId: "host-b" };
    const storage = await seed(memoryStorage(), [a, b]);
    const delayed = delayedRead(storage);
    const journal = createPendingDraftPersistence(delayed.storage);
    journal.retireHost("host");
    const recoveredB = { ...b, model: createPendingInputModel() };
    journal.reconcile("host-b", b.scope, [recoveredB]);
    delayed.read.resolve(storage.raw());
    await journal.flush();
    expect(recoveredB.model.getState().otherTexts).toEqual({ 0: "Answer 1" });
    expect(rows(storage)).toHaveLength(1);
    journal.dispose();
  });

  it("an explicitly observed removed host retires without a visible card, retaining another host", async () => {
    const a = binding();
    const b = { ...binding(), serverId: "host-b" };
    const storage = await seed(memoryStorage(), [a, b]);
    const delayed = delayedRead(storage);
    const journal = createPendingDraftPersistence(delayed.storage);
    journal.retireHost("host");
    delayed.read.resolve(storage.raw());
    await journal.ready;
    const current = { ...b, model: createPendingInputModel() };
    journal.reconcile("host-b", b.scope, [current]);
    await journal.flush();
    expect(current.model.getState().otherTexts[0]).toBe("Answer 1");
    expect(rows(storage)).toHaveLength(1);
    expect(storage.raw()).not.toContain("Answer 0");
    journal.dispose();
  });

  it("pauses a reconnect until live canonical hydration and keeps edits made while storage loads", async () => {
    const storage = await seed();
    const delayed = delayedRead(storage);
    const journal = createPendingDraftPersistence(delayed.storage);
    const current = binding();
    journal.reconcile("host", current.scope, [current]);
    journal.pause("host");
    delayed.read.resolve(storage.raw());
    await journal.ready;
    expect(current.model.getState().otherTexts).toEqual({});
    current.model.update({ otherTexts: { 0: "New local edit" } });
    journal.reconcile("host", current.scope, [current]);
    await journal.flush();
    expect(current.model.getState().otherTexts).toEqual({ 0: "New local edit" });
    expect(storage.raw()).toContain("New local edit");
    journal.dispose();
  });

  it("does not overwrite typing that races a late storage result", async () => {
    const storage = await seed();
    const delayed = delayedRead(storage);
    const journal = createPendingDraftPersistence(delayed.storage);
    const current = binding();
    journal.reconcile("host", current.scope, [current]);
    current.model.update({ otherTexts: { 0: "Typed during hydration" } });
    delayed.read.resolve(storage.raw());
    await journal.flush();
    expect(current.model.getState().otherTexts[0]).toBe("Typed during hydration");
    expect(storage.raw()).toContain("Typed during hydration");
    journal.dispose();
  });

  it("retires a resolved invisible card and detaches its old model", async () => {
    const storage = await seed();
    const journal = createPendingDraftPersistence(storage);
    const current = binding();
    journal.reconcile("host", current.scope, [current]);
    await journal.ready;
    journal.reconcile("host", current.scope, []);
    current.model.update({ otherTexts: { 0: "Late edit of resolved card" } });
    await journal.flush();
    expect(rows(storage)).toEqual([]);
    journal.dispose();
  });

  it("preserves failed answers but retires accepted answer checkpoints without persisting a grant", async () => {
    const storage = memoryStorage();
    const current = binding();
    const journal = createPendingDraftPersistence(storage);
    journal.reconcile("host", current.scope, [current]);
    await journal.ready;
    current.model.update({ otherTexts: { 0: "Still editable" } });
    const send = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const input = { isCurrent: () => true, send, response: { behavior: "allow" as const } };
    await current.model.respond(input);
    await journal.flush();
    expect(rows(storage)).toHaveLength(1);
    await current.model.respond(input);
    await journal.flush();
    expect(rows(storage)).toEqual([]);
    expect(current.model.getState().otherTexts[0]).toBe("Still editable");
    expect(send).toHaveBeenCalledTimes(2);
    journal.dispose();
  });

  it("expires records both at startup and while waiting for a canonical reconnect", async () => {
    let clock = 1_000;
    const storage = memoryStorage();
    const first = createPendingDraftPersistence(storage, () => clock);
    const original = binding();
    first.reconcile("host", original.scope, [original]);
    await first.ready;
    original.model.update({ otherTexts: { 0: "Expires" } });
    await first.flush();
    first.dispose();
    const journal = createPendingDraftPersistence(storage, () => clock);
    await journal.ready;
    clock += PENDING_DRAFT_TTL_MS;
    const next = binding();
    journal.reconcile("host", next.scope, [next]);
    await journal.flush();
    expect(next.model.getState().otherTexts).toEqual({});
    expect(rows(storage)).toEqual([]);
    journal.dispose();
  });

  it("background canonical snapshots do not extend retention without a new edit", async () => {
    let clock = 1_000;
    const storage = memoryStorage();
    const journal = createPendingDraftPersistence(storage, () => clock);
    const current = binding();
    journal.reconcile("host", current.scope, [current]);
    await journal.ready;
    current.model.update({ otherTexts: { 0: "Expires after my edit" } });
    await journal.flush();
    clock += PENDING_DRAFT_TTL_MS - 1;
    journal.reconcile("host", current.scope, [
      { ...current, permission: structuredClone(permission) },
    ]);
    await journal.flush();
    expect(JSON.parse(storage.raw()!).records[0].updatedAt).toBe(1_000);
    clock++;
    journal.reconcile("host", current.scope, [current]);
    await journal.flush();
    expect(rows(storage)).toEqual([]);
    expect(current.model.getState().otherTexts[0]).toBe("Expires after my edit");
    await journal.dispose();
  });

  it("bounds record count and bytes, reporting an oversized answer as memory only", async () => {
    const storage = memoryStorage();
    const journal = createPendingDraftPersistence(storage);
    const entries = Array.from({ length: 40 }, (_, index) => ({
      ...binding(),
      permission: { ...permission, agentId: `agent-${index}` },
    }));
    journal.reconcile("host", entries[0].scope, entries);
    await journal.ready;
    entries.forEach((entry) => entry.model.update({ otherTexts: { 0: "A small draft" } }));
    await journal.flush();
    expect(rows(storage).length).toBeLessThanOrEqual(PENDING_DRAFT_MAX_RECORDS);
    expect(Buffer.byteLength(storage.raw()!, "utf8")).toBeLessThanOrEqual(PENDING_DRAFT_MAX_BYTES);
    entries[0].model.update({ otherTexts: { 0: "x".repeat(4096) } });
    await journal.flush();
    expect(entries[0].model.getState().persistence).toBe("unavailable");
    expect(storage.raw()).not.toContain("x".repeat(4096));
    journal.dispose();
  });

  it.each(["Password", "API key", "secret", "private key"])(
    "keeps %s question answers memory only",
    async (question) => {
      const storage = memoryStorage();
      const journal = createPendingDraftPersistence(storage);
      const current = {
        ...binding(),
        permission: {
          ...permission,
          request: {
            ...permission.request,
            input: { questions: [{ header: "Input", question, options: [] }] },
          },
        },
      };
      journal.reconcile("host", current.scope, [current]);
      await journal.ready;
      current.model.update({ otherTexts: { 0: "Do not persist" } });
      await journal.flush();
      expect(storage.raw()).not.toContain("Do not persist");
      journal.dispose();
    },
  );

  it("rejects corrupt or excessive stored input without restoring it", async () => {
    for (const raw of [
      "{broken",
      JSON.stringify({ version: 1, records: [{ draft: { otherTexts: { 0: "Wrong schema" } } }] }),
      "x".repeat(PENDING_DRAFT_MAX_BYTES),
    ]) {
      const storage = memoryStorage();
      await storage.setItem("", raw);
      const journal = createPendingDraftPersistence(storage);
      const current = binding();
      journal.reconcile("host", current.scope, [current]);
      await journal.flush();
      expect(current.model.getState().otherTexts).toEqual({});
      expect(rows(storage)).toEqual([]);
      journal.dispose();
    }
  });

  it.each(["resolve", "reject"] as const)(
    "disposes a delayed %s without restoring or writing",
    async (completion) => {
      const storage = await seed();
      const delayed = delayedRead(storage);
      const write = vi.spyOn(delayed.storage, "setItem");
      const journal = createPendingDraftPersistence(delayed.storage);
      const current = binding();
      journal.reconcile("host", current.scope, [current]);
      journal.dispose();
      if (completion === "resolve") delayed.read.resolve(storage.raw());
      else delayed.read.reject(new Error("late failure"));
      await journal.ready;
      current.model.update({ otherTexts: { 0: "After disposal" } });
      expect(write).not.toHaveBeenCalled();
      expect(current.model.getState().persistence).toBe("memory");
    },
  );

  it("account retirement invalidates late success and late failure readers", async () => {
    for (const outcome of ["resolve", "reject"]) {
      const storage = await seed();
      const delayed = delayedRead(storage);
      const journal = createPendingDraftPersistence(delayed.storage);
      const stale = storage.raw();
      journal.clear();
      const current = binding(undefined, "account:B");
      journal.reconcile("host", current.scope, [current]);
      current.model.update({ otherTexts: { 0: "Account B answer" } });
      if (outcome === "resolve") delayed.read.resolve(stale);
      else delayed.read.reject(new Error("retired read"));
      await journal.flush();
      expect(current.model.getState().otherTexts[0]).toBe("Account B answer");
      expect(storage.raw()).not.toContain("Answer 0");
      expect(storage.raw()).toContain("Account B answer");
      journal.dispose();
    }
  });

  it.each(["retirement", "disposal"])(
    "a late invalid read after %s cannot delete a newer checkpoint",
    async (kind) => {
      const storage = await seed();
      const delayed = delayedRead(storage);
      const journal = createPendingDraftPersistence(delayed.storage);
      if (kind === "disposal") await journal.dispose();
      else {
        journal.clear();
        const current = binding(undefined, "new-account");
        journal.reconcile("host", current.scope, [current]);
        current.model.update({ otherTexts: { 0: "New account checkpoint" } });
        for (let tick = 0; tick < 10; tick++) await Promise.resolve();
      }
      const checkpoint = storage.raw();
      delayed.read.resolve("{invalid old read");
      await journal.ready;
      expect(storage.raw()).toBe(checkpoint);
      await journal.dispose();
    },
  );

  it("keeps in-memory typing and warns when the storage read or write fails", async () => {
    for (const failure of ["read", "write"]) {
      const storage = memoryStorage();
      const port = {
        ...storage,
        getItem: async () => {
          if (failure === "read") throw new Error("unavailable");
          return storage.raw();
        },
        setItem: async () => {
          throw new Error("unavailable");
        },
      };
      const journal = createPendingDraftPersistence(port);
      const current = binding();
      journal.reconcile("host", current.scope, [current]);
      await journal.ready;
      current.model.update({ otherTexts: { 0: "Keep me" } });
      await expect(journal.flush()).rejects.toThrow("PENDING_ANSWER_STORAGE_FAILED");
      expect(current.model.getState()).toMatchObject({
        otherTexts: { 0: "Keep me" },
        persistence: "unavailable",
      });
      journal.dispose();
    }
  });

  it("merges independent renderer checkpoints under the origin lock instead of erasing another answer", async () => {
    const storage = memoryStorage();
    let transaction = Promise.resolve();
    const locks = {
      request: (_name: string, write: () => Promise<void>) => {
        const result = transaction.then(write);
        transaction = result.catch(() => {});
        return result;
      },
    };
    const first = createPendingDraftPersistence(storage, Date.now, locks);
    const second = createPendingDraftPersistence(storage, Date.now, locks);
    const a = binding();
    const b = { ...binding(), permission: { ...permission, agentId: "second-agent" } };
    const aInSecond = { ...a, model: createPendingInputModel() };
    const bInFirst = { ...b, model: createPendingInputModel() };
    first.reconcile("host", a.scope, [a, bInFirst]);
    second.reconcile("host", b.scope, [aInSecond, b]);
    await Promise.all([first.flush(), second.flush()]);
    a.model.update({ otherTexts: { 0: "First window" } });
    b.model.update({ otherTexts: { 0: "Second window" } });
    await Promise.all([first.flush(), second.flush()]);
    expect(rows(storage)).toHaveLength(2);
    expect(storage.raw()).toContain("First window");
    expect(storage.raw()).toContain("Second window");
    first.reconcile("host", a.scope, [a]);
    await first.flush();
    expect(rows(storage)).toHaveLength(1);
    first.dispose();
    second.dispose();
  });

  it("a renderer with only host A preserves B paired later in a different renderer", async () => {
    const storage = memoryStorage();
    let transaction = Promise.resolve();
    const locks = {
      request: (_name: string, write: () => Promise<void>) => {
        const result = transaction.then(write);
        transaction = result.catch(() => {});
        return result;
      },
    };
    const a = binding();
    const first = createPendingDraftPersistence(storage, Date.now, locks);
    first.reconcile(a.serverId, a.scope, [a]);
    await first.ready;
    a.model.update({ otherTexts: { 0: "Window A" } });
    await first.flush();
    const second = createPendingDraftPersistence(storage, Date.now, locks);
    const b = { ...binding(), serverId: "host-b" };
    second.reconcile(b.serverId, b.scope, [b]);
    await second.ready;
    b.model.update({ otherTexts: { 0: "Window B" } });
    await second.flush();
    a.model.update({ otherTexts: { 0: "Window A edited later" } });
    await first.flush();
    expect(rows(storage)).toHaveLength(2);
    expect(storage.raw()).toContain("Window B");
    expect(storage.raw()).toContain("Window A edited later");
    first.retireHost("host");
    await first.flush();
    expect(rows(storage)).toHaveLength(1);
    expect(storage.raw()).toContain("Window B");
    first.dispose();
    second.dispose();
  });

  it("expiry of a cached row cannot delete a newer checkpoint from another renderer", async () => {
    let clock = 1_000;
    const storage = memoryStorage();
    let transaction = Promise.resolve();
    const locks = {
      request: (_name: string, write: () => Promise<void>) => {
        const result = transaction.then(write);
        transaction = result.catch(() => {});
        return result;
      },
    };
    const b = { ...binding(), serverId: "host-b" };
    const second = createPendingDraftPersistence(storage, () => clock, locks);
    second.reconcile(b.serverId, b.scope, [b]);
    await second.ready;
    b.model.update({ otherTexts: { 0: "Old B" } });
    await second.flush();
    const a = binding();
    const first = createPendingDraftPersistence(storage, () => clock, locks);
    first.reconcile(a.serverId, a.scope, [a]);
    await first.ready;
    a.model.update({ otherTexts: { 0: "Old A" } });
    await first.flush();
    clock += PENDING_DRAFT_TTL_MS - 1;
    b.model.update({ otherTexts: { 0: "Newer B in another window" } });
    await second.flush();
    clock += 2;
    a.model.update({ otherTexts: { 0: "New A" } });
    await first.flush();
    expect(storage.raw()).toContain("Newer B in another window");
    expect(storage.raw()).toContain("New A");
    await first.dispose();
    await second.dispose();
  });
});
