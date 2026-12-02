import { expect, test, vi } from "vitest";
import {
  ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES,
  ACCOUNT_LIST_SYNC_LOCAL_MAX_TOTAL_BYTES,
  createDurableSyncStorage,
  durableBytes,
  type DurableWriteResult,
} from "./storage";
import { accountListEntryKey, type AccountListEntries } from "@getpaseo/protocol/account-list-sync";
import AsyncStorage from "@react-native-async-storage/async-storage";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));
const userId = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const chat = (agentId: string): AccountListEntries => {
  const entry = {
    kind: "chat" as const,
    workspaceKey: "host:workspace",
    agentId,
    open: false,
    hidden: true,
    pinned: false,
  };
  return { [accountListEntryKey(entry)]: entry };
};
const many = (count: number, prefix = "a"): AccountListEntries =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => Object.entries(chat(`${prefix}${index}`))[0]),
  );

/** Records every backing call so deletion is observable, not inferred. */
function backing() {
  const store = new Map<string, string>();
  const calls: string[] = [];
  return {
    store,
    calls,
    async getItem(name: string) {
      calls.push("getItem");
      return store.get(name) ?? null;
    },
    async setItem(name: string, value: string) {
      calls.push("setItem");
      store.set(name, value);
    },
    async removeItem(name: string) {
      calls.push("removeItem");
      store.delete(name);
    },
  };
}

/** A device whose writes fail, as a full or read-only filesystem would. */
function failingBacking(secret: string) {
  const inner = backing();
  return {
    ...inner,
    async setItem() {
      inner.calls.push("setItem");
      throw new Error(`EROFS: read-only file system, ${secret}`);
    },
  };
}
const state = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  pendingByAccount: {},
  cachedByAccount: {},
  localBackup: null,
  ...over,
});

/** Every string reachable from a value, including any `cause` chain and own properties. */
function reachableText(value: unknown, depth = 0): string {
  if (depth > 6) return "";
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  const parts: string[] = [];
  for (const [name, item] of Object.entries(value as Record<string, unknown>))
    parts.push(`${name}=${reachableText(item, depth + 1)}`);
  parts.push(reachableText((value as { cause?: unknown }).cause, depth + 1));
  return parts.join("\n");
}

test("pending larger than the network budget survives a restart intact", async () => {
  const backend = backing();
  const storage = createDurableSyncStorage({ backing: backend });
  // Over the 262,144-byte network budget and far past 2,048 entries, but structurally
  // valid and within this device's practical budget, so it is stored verbatim.
  const pending = many(4000);
  expect(durableBytes(pending)).toBeGreaterThan(262144);
  expect(Object.keys(pending)).toHaveLength(4000);
  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: pending } }),
    version: 1,
  });
  expect(backend.calls).not.toContain("removeItem");

  const restored = await createDurableSyncStorage({ backing: backend }).getItem("k");
  const restoredPending =
    (restored as { state: { pendingByAccount: Record<string, AccountListEntries> } }).state
      .pendingByAccount[userId] ?? {};
  expect(Object.keys(restoredPending)).toHaveLength(4000);
});

test("a structurally invalid write leaves the stored envelope byte-for-byte unchanged", async () => {
  const backend = backing();
  const storage = createDurableSyncStorage({ backing: backend });
  // Last good contains the offending account itself, a second account and the backup.
  const good = state({
    pendingByAccount: { [userId]: chat("offending"), [other]: chat("second") },
    cachedByAccount: { [userId]: chat("cached") },
    localBackup: chat("backup"),
    enabled: false,
  });
  await storage.setItem("k", { state: good, version: 1 });
  const before = backend.store.get("k");

  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: { bad: { kind: "chat" } } } }),
    version: 1,
  });
  expect(backend.store.get("k")).toBe(before);
  expect(backend.calls).not.toContain("removeItem");

  const restored = await storage.getItem("k");
  expect(restored?.state.pendingByAccount[userId]).toEqual(chat("offending"));
  expect(restored?.state.pendingByAccount[other]).toEqual(chat("second"));
  expect(restored?.state.cachedByAccount[userId]).toEqual(chat("cached"));
  expect(restored?.state.localBackup).toEqual(chat("backup"));
  expect(restored?.state.enabled).toBe(false);
});

test("a write exceeding the local budget retains the last good envelope exactly", async () => {
  const backend = backing();
  // Production limits are megabytes; scale them down so the refusal path is reachable
  // with a small fixture. The relative behaviour is identical.
  const storage = createDurableSyncStorage({
    backing: backend,
    maxBytes: durableBytes(chat("small")) * 4,
    maxEntries: 64,
  });
  const lastGood = state({
    pendingByAccount: { [userId]: chat("offending"), [other]: chat("second") },
    localBackup: chat("backup"),
  });
  await storage.setItem("k", { state: lastGood, version: 1 });
  const before = backend.store.get("k");
  expect(before).toBeTruthy();

  // Over the local budget, but structurally valid: still refused, still nothing changed.
  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: many(40, "huge") }, localBackup: chat("backup") }),
    version: 2,
  });
  expect(backend.store.get("k")).toBe(before);
  expect(backend.calls).not.toContain("removeItem");

  const restored = await storage.getItem("k");
  expect(restored?.state.pendingByAccount[userId]).toEqual(chat("offending"));
  expect(restored?.state.pendingByAccount[other]).toEqual(chat("second"));
  expect(restored?.state.localBackup).toEqual(chat("backup"));
});

test("a refused write never deletes storage, and oversized valid data is never removed", async () => {
  const backend = backing();
  const storage = createDurableSyncStorage({ backing: backend, maxBytes: 1024, maxEntries: 8 });
  await storage.setItem("k", { state: state({ localBackup: chat("device") }), version: 1 });
  await storage.setItem("k", { state: state({ localBackup: many(4000, "b") }), version: 2 });
  expect(backend.calls).not.toContain("removeItem");
  expect(backend.store.has("k")).toBe(true);
  // The original backup, not the rejected proposal, is what survived.
  expect((await storage.getItem("k"))?.state.localBackup).toEqual(chat("device"));
});

test("a write refuses without erasing old data and says so rather than dropping anything", async () => {
  const backend = backing();
  const results: DurableWriteResult[] = [];
  const storage = createDurableSyncStorage({
    backing: backend,
    maxBytes: 1024,
    maxEntries: 8,
    onWriteResult: (result) => results.push(result),
  });
  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: chat("keep") }, localBackup: chat("device") }),
    version: 1,
  });
  const before = backend.store.get("k");
  const setCalls = backend.calls.filter((call) => call === "setItem").length;

  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: many(4000, "huge") } }),
    version: 2,
  });
  // No write was attempted at all, so the previous bytes are untouched and readable.
  expect(backend.calls.filter((call) => call === "setItem")).toHaveLength(setCalls);
  expect(backend.store.get("k")).toBe(before);
  expect((await storage.getItem("k"))?.state.pendingByAccount[userId]).toEqual(chat("keep"));
  expect(backend.calls).not.toContain("removeItem");
  // The refusal is reported, so the row can stop claiming the changes were kept.
  expect(results).toEqual([{ status: "stored" }, { status: "rejected", reason: "per-map" }]);
});

test("an aggregate over the total budget is refused and keeps last good", async () => {
  const backend = backing();
  const results: DurableWriteResult[] = [];
  // Each account's map is comfortably inside the per-map budget; together they are not.
  const storage = createDurableSyncStorage({
    backing: backend,
    maxBytes: 4096,
    maxEntries: 64,
    maxTotalBytes: durableBytes(chat("a")) * 3,
    onWriteResult: (result) => results.push(result),
  });
  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: chat("first") } }),
    version: 1,
  });
  const before = backend.store.get("k");
  expect(results.at(-1)).toEqual({ status: "stored" });

  await storage.setItem("k", {
    state: state({
      pendingByAccount: { [userId]: chat("first"), [other]: chat("second") },
      cachedByAccount: { [userId]: chat("cached") },
      localBackup: chat("backup"),
    }),
    version: 2,
  });
  expect(results.at(-1)).toEqual({ status: "rejected", reason: "aggregate" });
  expect(backend.store.get("k")).toBe(before);
  // Nothing was pruned to make it fit, and no account lost its pending changes.
  const restored = await storage.getItem("k");
  expect(Object.keys(restored!.state.pendingByAccount)).toEqual([userId]);
  expect(backend.calls).not.toContain("removeItem");
});

test("the aggregate ceiling measures the whole envelope, backup included", async () => {
  const backend = backing();
  // One small map that fits per-map, plus a backup, together past the total ceiling.
  const storage = createDurableSyncStorage({
    backing: backend,
    maxBytes: 4096,
    maxEntries: 64,
    maxTotalBytes: durableBytes(chat("a")) * 2,
  });
  await storage.setItem("k", {
    state: state({ localBackup: chat("backup") }),
    version: 1,
  });
  expect(backend.store.has("k")).toBe(true);
  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: chat("a") }, localBackup: chat("backup") }),
    version: 2,
  });
  // Refused, and the earlier bytes are what remain.
  expect(backend.store.get("k")).toBe(
    JSON.stringify({ state: state({ localBackup: chat("backup") }), version: 1 }),
  );
  expect(backend.calls).not.toContain("removeItem");
});

test("a smaller proposal is always accepted, so the budget can never wedge the device", async () => {
  const backend = backing();
  const storage = createDurableSyncStorage({
    backing: backend,
    maxBytes: 4096,
    maxEntries: 64,
    maxTotalBytes: durableBytes(chat("a")) * 3,
  });
  const tooBig = {
    state: state({
      pendingByAccount: { [userId]: chat("first"), [other]: chat("second") },
      cachedByAccount: { [userId]: chat("cached") },
      localBackup: chat("backup"),
    }),
    version: 2,
  };
  await storage.setItem("k", tooBig);
  // Nothing was stored, because nothing could be stored.
  expect(backend.store.get("k")).toBeUndefined();
  // The same state after pending drains is smaller, so it is stored.
  await storage.setItem("k", { state: state({ pendingByAccount: {} }), version: 3 });
  expect((await storage.getItem("k"))?.state.pendingByAccount).toEqual({});
});

test("an envelope larger than the current aggregate budget still hydrates intact", async () => {
  const backend = backing();
  // Stored under a generous total budget...
  await createDurableSyncStorage({ backing: backend, maxTotalBytes: 64 * 1024 * 1024 }).setItem(
    "k",
    {
      state: state({
        pendingByAccount: { [userId]: many(4000, "huge") },
        localBackup: chat("backup"),
      }),
      version: 1,
    },
  );
  const before = backend.store.get("k");
  // ...and read through a device whose total budget is now smaller. Read is write-only-free:
  // the aggregate ceiling is never consulted here, so nothing is pruned.
  const restored = await createDurableSyncStorage({
    backing: backend,
    maxTotalBytes: durableBytes(chat("a")) * 2,
  }).getItem("k");
  expect(Object.keys(restored!.state.pendingByAccount[userId])).toHaveLength(4000);
  expect(restored!.state.localBackup).toEqual(chat("backup"));
  expect(backend.store.get("k")).toBe(before);
  expect(backend.calls).not.toContain("removeItem");
});

test("a backing failure is reported, sanitized, and resolves rather than throwing", async () => {
  const secret = "sk_live_fixture_do_not_leak";
  const backend = failingBacking(secret);
  const results: DurableWriteResult[] = [];
  const storage = createDurableSyncStorage({
    backing: backend,
    onWriteResult: (result) => results.push(result),
  });
  // A device failure must not reject the caller's persistence promise or throw out of here.
  await expect(
    storage.setItem("k", { state: state({ localBackup: chat("a") }), version: 1 }),
  ).resolves.toBeUndefined();
  expect(results).toEqual([{ status: "failed", reason: "backing" }]);
  // Only the category travels: no filesystem detail, no cause, nothing enumerable.
  const outcome = results[0];
  expect(Object.keys(outcome)).toEqual(["status", "reason"]);
  expect(reachableText(outcome)).not.toContain(secret);
  expect(reachableText(outcome)).not.toContain("EROFS");
  expect(backend.store.has("k")).toBe(false);
});

test("a callback that always writes terminates: two writes, one notification", async () => {
  const backend = backing();
  const results: DurableWriteResult[] = [];
  let storage: ReturnType<typeof createDurableSyncStorage>;
  storage = createDurableSyncStorage({
    backing: backend,
    // Unconditional: every notification triggers another write. Suppression has to be decided
    // at invocation, or the queued write runs after the flag clears and the chain runs away.
    // The cap exists only so a regression fails fast. Each queued write resumes through
    // promise continuations, so an uncapped chain never yields to the event loop and starves
    // the timer that would report the failure, hanging the whole suite instead.
    onWriteResult: (result) => {
      results.push(result);
      if (results.length > 3) return;
      void storage.setItem("k", {
        state: state({ pendingByAccount: { [other]: chat("nested") } }),
        version: results.length + 1,
      });
    },
  });
  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: chat("outer") } }),
    version: 1,
  });
  // Long enough for the chained writes to have landed, had they been going to.
  await new Promise((resolve) => setTimeout(resolve, 60));
  // Finite: one notification for the requested write, one stored write it caused.
  expect(results).toEqual([{ status: "stored" }]);
  expect(backend.calls.filter((call) => call === "setItem")).toHaveLength(2);
  // The callback-origin write was stored rather than dropped.
  const stored = await storage.getItem("k");
  expect(Object.keys(stored!.state.pendingByAccount)).toEqual([other]);
}, 5000);

test("the aggregate ceiling bounds the stored string, wrapper and version included", async () => {
  const backend = backing();
  const small = state({ localBackup: chat("backup") });
  const serialized = JSON.stringify({ state: small, version: 1 });
  // A ceiling that the state alone would fit but the stored string does not.
  const storage = createDurableSyncStorage({
    backing: backend,
    maxBytes: 65536,
    maxEntries: 65536,
    maxTotalBytes: serialized.length - 1,
  });
  await storage.setItem("k", { state: small, version: 1 });
  expect(backend.store.has("k")).toBe(false);
  // One byte more and the exact stored string is accepted.
  await createDurableSyncStorage({
    backing: backend,
    maxBytes: 65536,
    maxEntries: 65536,
    maxTotalBytes: serialized.length,
  }).setItem("k", { state: small, version: 1 });
  expect(backend.store.get("k")).toBe(serialized);
});

test("the newest write decides the reported outcome, never a stale earlier one", async () => {
  const backend = backing();
  const results: DurableWriteResult[] = [];
  const storage = createDurableSyncStorage({
    backing: backend,
    maxBytes: 1024,
    maxEntries: 8,
    onWriteResult: (result) => results.push(result),
  });
  // Both are issued without awaiting, so they overlap in time.
  const first = storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: chat("keep") } }),
    version: 1,
  });
  const second = storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: many(4000, "huge") } }),
    version: 2,
  });
  await Promise.all([first, second]);
  // Serialized, so the refusal that is last in the newest state is the last one reported and
  // a stale success cannot clear it.
  expect(results).toEqual([{ status: "stored" }, { status: "rejected", reason: "per-map" }]);
  expect(results.at(-1)?.status).toBe("rejected");
});

test("a callback may trigger a write: it is serialized, stored, and reported once", async () => {
  const backend = backing();
  const results: DurableWriteResult[] = [];
  let storage: ReturnType<typeof createDurableSyncStorage>;
  storage = createDurableSyncStorage({
    backing: backend,
    onWriteResult: (result) => {
      results.push(result);
      // A callback that triggers another write, exactly what the notification guard has to
      // survive. The write itself must not be suppressed: only the recursive notification is.
      if (results.length === 1)
        void storage.setItem("k", {
          state: state({ pendingByAccount: { [other]: chat("nested") } }),
          version: 2,
        });
    },
  });
  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: chat("outer") } }),
    version: 1,
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  // The requested write reported once. The write it caused is stored but never reports,
  // which is what stops the chain from running away.
  expect(results).toEqual([{ status: "stored" }]);
  // The nested write landed rather than being dropped.
  const stored = await storage.getItem("k");
  expect(Object.keys(stored!.state.pendingByAccount)).toEqual([other]);
});

test("the re-entrancy guard never drops a legitimate concurrent state write", async () => {
  const backend = backing();
  const results: DurableWriteResult[] = [];
  const storage = createDurableSyncStorage({
    backing: backend,
    onWriteResult: (result) => results.push(result),
  });
  // Three writes issued together: all must be stored, in order, each reported once.
  const writes = [1, 2, 3].map((index) =>
    storage.setItem("k", {
      state: state({ pendingByAccount: { [`${userId}`]: chat(`agent-${index}`) } }),
      version: index,
    }),
  );
  await Promise.all(writes);
  expect(backend.store.get("k")).toContain("agent-3");
  expect(results).toEqual([{ status: "stored" }, { status: "stored" }, { status: "stored" }]);
});

test("a structurally invalid proposal is reported as rejected, never silently dropped", async () => {
  const backend = backing();
  const results: DurableWriteResult[] = [];
  const storage = createDurableSyncStorage({
    backing: backend,
    onWriteResult: (result) => results.push(result),
  });
  await storage.setItem("k", {
    state: state({ pendingByAccount: { [userId]: { broken: true } } }),
    version: 1,
  });
  expect(results).toEqual([{ status: "rejected", reason: "invalid" }]);
  expect(backend.store.has("k")).toBe(false);
  expect(backend.calls).not.toContain("removeItem");
});

test("hydration never prunes: a tightened budget cannot prune stored pending maps", async () => {
  const backend = backing();
  // Two accounts whose combined size exceeds the smaller device's per-account cap.
  const first = many(40, "first");
  const second = many(40, "second");
  expect(durableBytes(first) + durableBytes(second)).toBeGreaterThan(
    durableBytes(chat("small")) * 4,
  );
  await createDurableSyncStorage({ backing: backend }).setItem("k", {
    state: state({ pendingByAccount: { [userId]: first, [other]: second } }),
    version: 1,
  });
  const before = backend.store.get("k");

  // Read through a device whose budget no longer accommodates either map. Both must
  // hydrate intact, because the normal write that follows hydration would otherwise
  // persist a pruned envelope over good bytes.
  const tightened = createDurableSyncStorage({
    backing: backend,
    maxBytes: durableBytes(chat("small")) * 4,
    maxEntries: 64,
  });
  const restored = await tightened.getItem("k");
  expect(restored?.state.pendingByAccount[userId]).toEqual(first);
  expect(restored?.state.pendingByAccount[other]).toEqual(second);
  // And the rehydration write must reproduce the envelope exactly.
  await tightened.setItem("k", restored!);
  expect(backend.store.get("k")).toBe(before);
});

test("hydration never prunes by account count", async () => {
  const backend = backing();
  // Far more accounts than any previous cap would have allowed.
  const accounts: Record<string, AccountListEntries> = {};
  for (let index = 0; index < 40; index++) accounts[`account-${index}`] = chat(`agent-${index}`);
  await createDurableSyncStorage({ backing: backend }).setItem("k", {
    state: state({ pendingByAccount: accounts }),
    version: 1,
  });
  const restored = await createDurableSyncStorage({ backing: backend }).getItem("k");
  expect(Object.keys(restored!.state.pendingByAccount)).toHaveLength(40);
  for (const [name, expected] of Object.entries(accounts))
    expect(restored!.state.pendingByAccount[name]).toEqual(expected);
  // The rehydration write reproduces the same 40 accounts rather than a capped subset.
  await createDurableSyncStorage({ backing: backend }).setItem("k", restored!);
  const after = await createDurableSyncStorage({ backing: backend }).getItem("k");
  expect(Object.keys(after!.state.pendingByAccount)).toHaveLength(40);
});

test("a structurally broken envelope salvages its individually valid accounts", async () => {
  const backend = backing();
  // `version` is not a number, so the envelope fails to parse as a whole, while the
  // accounts inside it are individually valid.
  backend.store.set(
    "k",
    JSON.stringify({
      state: {
        enabled: false,
        pendingByAccount: { [userId]: chat("keep"), [other]: { broken: true } },
        localBackup: chat("backup"),
        cachedByAccount: {},
      },
      version: "not-a-number",
    }),
  );
  const restored = await createDurableSyncStorage({ backing: backend }).getItem("k");
  expect(restored?.state.pendingByAccount[userId]).toEqual(chat("keep"));
  expect(restored?.state.localBackup).toEqual(chat("backup"));
  expect(restored?.state.enabled).toBe(false);
  // The malformed account is the only one lost.
  expect(restored?.state.pendingByAccount[other]).toBeUndefined();
  // Nothing was removed: the original bytes are still available.
  expect(backend.calls).not.toContain("removeItem");
});

test("an envelope from an older schema still yields its recovery data", async () => {
  const backend = backing();
  // A field this revision no longer persists, and a per-account map that is still valid.
  backend.store.set(
    "k",
    JSON.stringify({
      state: {
        enabled: true,
        pendingByAccount: { [userId]: chat("legacy"), [other]: chat("legacy-two") },
        localBackup: chat("legacy-backup"),
        cachedByAccount: { [userId]: chat("legacy-cache") },
        droppedOnRead: { [userId]: { entries: 1, bytes: 1 } },
      },
      version: 1,
    }),
  );
  const restored = await createDurableSyncStorage({ backing: backend }).getItem("k");
  expect(restored?.state.pendingByAccount[userId]).toEqual(chat("legacy"));
  expect(restored?.state.pendingByAccount[other]).toEqual(chat("legacy-two"));
  expect(restored?.state.localBackup).toEqual(chat("legacy-backup"));
  expect(restored?.state.cachedByAccount[userId]).toEqual(chat("legacy-cache"));
  expect(backend.calls).not.toContain("removeItem");
});

test("unreadable bytes are the only case that clears storage, and never on write", async () => {
  const backend = backing();
  backend.store.set("k", "{not json");
  const storage = createDurableSyncStorage({ backing: backend });
  expect(await storage.getItem("k")).toBeNull();
  expect(backend.calls).toContain("removeItem");

  const writes = backing();
  await createDurableSyncStorage({ backing: writes }).setItem("k", {
    state: state({ localBackup: null }),
    version: "bad" as unknown as number,
  });
  expect(writes.calls).not.toContain("removeItem");
  expect(writes.store.has("k")).toBe(false);
});

test("the local budgets are independent of, and far larger than, the network budget", () => {
  expect(ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES).toBeGreaterThan(262144);
  expect(ACCOUNT_LIST_SYNC_LOCAL_MAX_TOTAL_BYTES).toBeGreaterThan(
    ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES,
  );
  expect(ACCOUNT_LIST_SYNC_LOCAL_MAX_TOTAL_BYTES).toBe(32 * 1024 * 1024);
  expect(durableBytes(chat("a"))).toBeLessThan(ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES);
});

test("a missing backing store is refused rather than defaulted", () => {
  expect(() => createDurableSyncStorage({} as never)).toThrow("ACCOUNT_LIST_SYNC_STORAGE_REQUIRED");
  // The app's real default is AsyncStorage, proven by the store wiring test below.
  expect(AsyncStorage).toBeTypeOf("object");
});
