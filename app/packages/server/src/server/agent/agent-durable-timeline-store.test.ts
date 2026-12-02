import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  createAgentDurableTimelineStore,
  AgentDurableTimelineStore,
} from "./agent-durable-timeline-store.js";
import type { AgentTimelineRow } from "./agent-timeline-store-types.js";
import { InMemoryAgentTimelineStore } from "./agent-timeline-store.js";

let directory: string;
let file: string;
let store: AgentDurableTimelineStore;
const timestamp = "2026-10-12T12:00:00.000Z";
const user = (seq = 1, text = "Approved prompt"): AgentTimelineRow => ({
  seq,
  timestamp,
  item: { type: "user_message", text, clientMessageId: "message" },
  turnId: "turn",
});
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "amble-durable-timeline-"));
  file = path.join(directory, "timeline.sqlite");
  store = createAgentDurableTimelineStore(file);
});
afterEach(async () => {
  store.close();
  if (
    path.dirname(directory) !== path.resolve(tmpdir()) ||
    !path.basename(directory).startsWith("amble-durable-timeline-")
  )
    throw new Error("Invalid temporary target");
  await rm(directory, { recursive: true, force: true });
});

test("reopen retains exact rows, sequence, epoch, turn and dispatch identity", async () => {
  await store.ensureCommittedEpoch("agent", "durable-epoch");
  await store.bulkInsert("agent", [user()]);
  const assistant = await store.appendCommitted(
    "agent",
    { type: "assistant_message", text: "Canonical response" },
    { timestamp, turnId: "turn" },
  );
  expect(assistant.seq).toBe(2);
  store.close();
  store = createAgentDurableTimelineStore(file);
  expect(await store.getCommittedEpoch("agent")).toBe("durable-epoch");
  expect(await store.getCommittedRows("agent")).toEqual([user(), assistant]);
  expect((await store.fetchCommitted("agent", { limit: 0 })).window.nextSeq).toBe(3);
  expect(await store.getLastAssistantMessage("agent")).toBe("Canonical response");
});

test("conflicting row transaction rolls back the full batch and idempotent equivalent rows remain safe", async () => {
  await store.bulkInsert("agent", [user()]);
  await expect(
    store.bulkInsert("agent", [user(2, "New row"), user(1, "Changed approval")]),
  ).rejects.toThrow("AGENT_TIMELINE_STORAGE_CONFLICT");
  expect(await store.getCommittedRows("agent")).toEqual([user()]);
  await store.bulkInsert("agent", [
    {
      ...user(),
      item: { clientMessageId: "message", text: "Approved prompt", type: "user_message" },
    },
  ]);
  expect(await store.getLatestCommittedSeq("agent")).toBe(1);
});

test("host enrichment preserves exact prompt identity and denies turn or text relabelling", async () => {
  const original = { ...user(), turnId: undefined };
  await store.bulkInsert("agent", [original]);
  const enriched = {
    ...user(),
    providerMessageId: "native-user",
    item: { ...user().item, messageId: "native-user" },
  };
  await store.updateCommittedRow("agent", enriched);
  expect(await store.getCommittedRows("agent")).toEqual([enriched]);
  await expect(
    store.updateCommittedRow("agent", { ...enriched, turnId: "borrowed-turn" }),
  ).rejects.toThrow("CONFLICT");
  await expect(store.updateCommittedRow("agent", user(1, "Different content"))).rejects.toThrow(
    "CONFLICT",
  );
});

test.each([false, true])(
  "provider echo enrichment normalizes optional fields (attachment=%s) and is safe to replay",
  async (attachment) => {
    const memory = new InMemoryAgentTimelineStore();
    memory.initialize("agent");
    const submitted = memory.append(
      "agent",
      {
        ...user().item,
        // Provider/RAM objects can retain keys that JSON persistence erases.
        images: undefined,
        attachments: attachment
          ? [
              {
                type: "text",
                mimeType: "text/plain",
                text: "Retained attachment",
                title: undefined,
                externalResource: undefined,
              },
            ]
          : undefined,
        taskMode: undefined,
      },
      { timestamp, turnId: "turn" },
    );
    await store.bulkInsert("agent", [submitted]);
    const enriched = memory.enrichSubmittedUserMessage("agent", "message", "native-user")!;
    await store.updateCommittedRow("agent", enriched);
    await store.updateCommittedRow("agent", enriched);
    expect(await store.getCommittedRows("agent")).toEqual([
      JSON.parse(JSON.stringify({ ...submitted, providerMessageId: "native-user" })),
    ]);
    expect((await store.fetchCommitted("agent")).rows).toMatchObject([
      { seq: 1, providerMessageId: "native-user", item: user().item },
    ]);
  },
);

test("partial enrichments from two writers merge without losing known identity", async () => {
  const original = { ...user(), turnId: undefined };
  await store.bulkInsert("agent", [original]);
  const peer = createAgentDurableTimelineStore(file);
  try {
    const provider = {
      ...original,
      providerMessageId: "native-user",
      item: { ...original.item, messageId: "native-user" },
    };
    await peer.updateCommittedRow("agent", provider);
    await store.updateCommittedRow("agent", user());
    await peer.updateCommittedRow("agent", provider);
    // A late original observation cannot remove the already committed IDs.
    await store.updateCommittedRow("agent", original);
    expect(await store.getCommittedRows("agent")).toEqual([{ ...provider, turnId: "turn" }]);
    await expect(
      peer.updateCommittedRow("agent", {
        ...provider,
        providerMessageId: "another-native-user",
      }),
    ).rejects.toThrow("AGENT_TIMELINE_STORAGE_CONFLICT");
    expect(await store.getLatestCommittedSeq("agent")).toBe(1);
  } finally {
    peer.close();
  }
});

test.each(["timestamp", "clientMessageId", "missing-seq"])(
  "enrichment still rejects changed %s without mutating committed history",
  async (changed) => {
    await store.bulkInsert("agent", [user()]);
    const input = {
      ...user(),
      ...(changed === "timestamp" ? { timestamp: "2026-10-13T12:00:00.000Z" } : {}),
      ...(changed === "clientMessageId"
        ? { item: { ...user().item, clientMessageId: "other" } }
        : {}),
      ...(changed === "missing-seq" ? { seq: 2 } : {}),
    };
    await expect(store.updateCommittedRow("agent", input)).rejects.toThrow("CONFLICT");
    expect(await store.getCommittedRows("agent")).toEqual([user()]);
  },
);

test("large reads yield to other requests and retain one snapshot across concurrent replacement", async () => {
  const original = Array.from({ length: 193 }, (_, index) => user(index + 1));
  await store.ensureCommittedEpoch("agent", "original");
  await store.bulkInsert("agent", original);
  const peer = createAgentDurableTimelineStore(file);
  let readFinished = false;
  let heartbeatBeforeReadFinished = false;
  const replacement = new Promise<void>((resolve, reject) => {
    setImmediate(() => {
      heartbeatBeforeReadFinished = !readFinished;
      peer
        .replaceCommitted("agent", { epoch: "replacement", rows: [user(1, "New history")] })
        .then(resolve, reject);
    });
  });
  try {
    const snapshot = await store.getCommittedSnapshot("agent");
    readFinished = true;
    await replacement;
    expect(heartbeatBeforeReadFinished).toBe(true);
    expect(snapshot).toEqual({ epoch: "original", rows: original, nextSeq: 194 });
    expect(await store.getCommittedSnapshot("agent")).toEqual({
      epoch: "replacement",
      rows: [user(1, "New history")],
      nextSeq: 2,
    });
  } finally {
    await replacement;
    peer.close();
  }
});

test("payload-heavy reads yield before the row-count budget and preserve every row", async () => {
  const original = [user(1, "x".repeat(140 * 1024)), user(2, "tail")];
  await store.bulkInsert("agent", original);
  let heartbeat = false;
  const tick = new Promise<void>((resolve) =>
    setImmediate(() => {
      heartbeat = true;
      resolve();
    }),
  );
  const rows = await store.getCommittedRows("agent");
  expect(heartbeat).toBe(true);
  await tick;
  expect(rows).toEqual(original);
});

test("queued snapshots see subsequent commits and a failed read does not poison the queue", async () => {
  const original = Array.from({ length: 193 }, (_, index) => user(index + 1));
  await store.bulkInsert("agent", original);
  const first = store.getCommittedSnapshot("agent");
  const second = store.getCommittedSnapshot("agent");
  await store.appendCommitted("agent", { type: "assistant_message", text: "next" }, { timestamp });
  expect((await first).nextSeq).toBe(194);
  expect((await second).nextSeq).toBe(195);
  await expect(store.getCommittedSnapshot("")).rejects.toThrow();
  expect(await store.getLastItem("agent")).toEqual({ type: "assistant_message", text: "next" });
  expect((await store.getCommittedSnapshot("agent")).nextSeq).toBe(195);
});

test("closing during a yielded read releases readers and refuses a partial snapshot", async () => {
  await store.bulkInsert(
    "agent",
    Array.from({ length: 193 }, (_, index) => user(index + 1)),
  );
  const closed = new Promise<void>((resolve) =>
    setImmediate(() => {
      store.close();
      resolve();
    }),
  );
  await expect(store.getCommittedSnapshot("agent")).rejects.toThrow(
    "AGENT_TIMELINE_STORAGE_UNAVAILABLE",
  );
  await closed;
  store = createAgentDurableTimelineStore(file);
  expect(await store.getLatestCommittedSeq("agent")).toBe(193);
});

test("last-item lookup does not deserialize unrelated older history", async () => {
  await store.bulkInsert("agent", [user(1), user(2, "last")]);
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const fixtureDatabase = new DatabaseSync(file);
  try {
    fixtureDatabase
      .prepare("UPDATE agent_rows SET body=? WHERE agent_id=? AND seq=?")
      .run("invalid JSON", "agent", 1);
    expect(await store.getLastItem("agent")).toEqual(user(2, "last").item);
    await expect(store.getCommittedSnapshot("agent")).rejects.toThrow(
      "AGENT_TIMELINE_STORAGE_UNAVAILABLE",
    );
    // The failed snapshot's reader must release its WAL transaction.
    expect(fixtureDatabase.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get().busy).toBe(0);
  } finally {
    fixtureDatabase.close();
  }
});

test("six-thousand-row history never parses the full transcript for last-item or last-reply", async () => {
  const rows = Array.from({ length: 5_998 }, (_, index) => user(index + 1, `row ${index + 1}`));
  rows.push({ seq: 5_999, timestamp, item: { type: "assistant_message", text: "final answer" } });
  rows.push(user(6_000, "follow-up"));
  await store.bulkInsert("agent", rows);
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const fixture = new DatabaseSync(file);
  try {
    // Any full-history read must fail; only the newest rows are valid.
    fixture
      .prepare("UPDATE agent_rows SET body=? WHERE agent_id=? AND seq<?")
      .run("invalid JSON", "agent", 5_999);
    const itemStarted = performance.now();
    expect(await store.getLastItem("agent")).toEqual(rows.at(-1)!.item);
    const itemMs = performance.now() - itemStarted;
    const replyStarted = performance.now();
    expect(await store.getLastAssistantMessage("agent")).toBe("final answer");
    const replyMs = performance.now() - replyStarted;
    // Smoke bound, not a benchmark: the deterministic proof is that the corrupt prefix
    // below still rejects a full snapshot while these two reads succeed.
    expect(itemMs).toBeLessThan(500);
    expect(replyMs).toBeLessThan(500);
    await expect(store.getCommittedRows("agent")).rejects.toThrow(
      "AGENT_TIMELINE_STORAGE_UNAVAILABLE",
    );
  } finally {
    fixture.close();
  }
});

test("last assistant reply scans back across trailing non-assistant rows and reports absence", async () => {
  await store.bulkInsert("agent", [
    user(1),
    { seq: 2, timestamp, item: { type: "assistant_message", text: "older answer" } },
    { seq: 3, timestamp, item: { type: "assistant_message", text: "newer answer" } },
    user(4, "follow-up"),
  ]);
  expect(await store.getLastAssistantMessage("agent")).toBe("newer answer");
  await store.bulkInsert("agent", [
    { seq: 5, timestamp, item: { type: "reasoning", text: "thinking" } },
  ]);
  expect(await store.getLastAssistantMessage("agent")).toBe("newer answer");
  await store.ensureCommittedEpoch("empty", "empty-epoch");
  expect(await store.getLastAssistantMessage("empty")).toBeNull();
});

test("atomic replacement rotates epoch and failures preserve the prior committed snapshot", async () => {
  await store.ensureCommittedEpoch("agent", "old");
  await store.bulkInsert("agent", [user()]);
  await expect(
    store.replaceCommitted("agent", { epoch: "new", rows: [user(1, "A"), user(1, "B")] }),
  ).rejects.toThrow("CONFLICT");
  expect(await store.getCommittedEpoch("agent")).toBe("old");
  expect(await store.getCommittedRows("agent")).toEqual([user()]);
  await store.replaceCommitted("agent", {
    epoch: "new",
    rows: [user(1, "Actual restored native history")],
  });
  expect(
    (await store.fetchCommitted("agent", { cursor: { epoch: "old", seq: 1 }, direction: "after" }))
      .staleCursor,
  ).toBe(true);
  await expect(store.setCommittedEpoch("agent", "silently-retargeted")).rejects.toThrow("CONFLICT");
});

test("delete retires epoch/rows and preserves independent provider-native transcript bytes", async () => {
  const nativeFile = path.join(directory, "native-transcript.jsonl");
  const text = '{"type":"user","text":"Retained native history"}\n';
  await writeFile(nativeFile, text);
  await store.bulkInsert("agent", [user()]);
  const old = await store.getCommittedEpoch("agent");
  await store.deleteAgent("agent");
  expect(await store.getCommittedRows("agent")).toEqual([]);
  expect(await store.getCommittedEpoch("agent")).not.toBe(old);
  expect(await readFile(nativeFile, "utf8")).toBe(text);
  store.close();
  store = createAgentDurableTimelineStore(file);
  expect(await store.getCommittedRows("agent")).toEqual([]);
});

test("atomic snapshot and paging pair rows with their durable epoch across another connection's replacement", async () => {
  await store.ensureCommittedEpoch("agent", "original-epoch");
  await store.bulkInsert("agent", [user()]);
  const peer = createAgentDurableTimelineStore(file);
  try {
    const retained = await store.getCommittedSnapshot("agent");
    await peer.replaceCommitted("agent", {
      epoch: "replacement-epoch",
      rows: [user(1, "Replacement native content"), user(2, "Second row")],
    });
    expect(retained).toEqual({ epoch: "original-epoch", rows: [user()], nextSeq: 2 });
    expect(await store.getCommittedSnapshot("agent")).toMatchObject({
      epoch: "replacement-epoch",
      nextSeq: 3,
    });
    const page = await store.fetchCommitted("agent", {
      direction: "after",
      cursor: { epoch: retained.epoch, seq: 1 },
      limit: 0,
    });
    expect(page).toMatchObject({ epoch: "replacement-epoch", staleCursor: true });
    expect(
      page.rows.map((row) => (row.item.type === "user_message" ? row.item.text : "?")),
    ).toEqual(["Replacement native content", "Second row"]);
  } finally {
    peer.close();
  }
});
