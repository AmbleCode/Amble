import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  createBotsRunAuditRpc,
  FileBotsRunAuditPersistence,
  rejectBotsRunAuditFrame,
  BotsRunAuditService,
} from "./index.js";

const roots: string[] = [];
afterEach(async () => {
  for (const directory of roots.splice(0)) await rm(directory, { recursive: true, force: true });
});
async function fixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-song-run-audit-rpc-"));
  roots.push(directory);
  const audit = new BotsRunAuditService(new FileBotsRunAuditPersistence(directory));
  for (let i = 0; i < 5; i += 1) {
    await audit.startRun({
      botId: `bot-${i % 2}`,
      initiator: { kind: i % 2 ? "schedule" : "person", sourceId: null },
      action: "schedule.run",
    });
  }
  return { audit, rpc: createBotsRunAuditRpc(audit) };
}
const owner = { ownerAllowed: () => true };

test("query pages newest first with a cursor and filters unattended runs", async () => {
  const f = await fixture();
  const first = await f.rpc.execute(owner, { action: "query", query: { limit: 2 } });
  expect(first).toMatchObject({
    type: "entries",
    entries: [{ seq: 4 }, { seq: 3 }],
    nextBeforeSeq: 3,
  });
  if (first.type !== "entries") throw new Error("unreachable");
  const next = await f.rpc.execute(owner, {
    action: "query",
    query: { limit: 2, beforeSeq: first.nextBeforeSeq! },
  });
  expect(next).toMatchObject({ entries: [{ seq: 2 }, { seq: 1 }] });
  const unattended = await f.rpc.execute(owner, { action: "query", query: { unattended: true } });
  expect(unattended).toMatchObject({ entries: [{ seq: 3 }, { seq: 1 }], nextBeforeSeq: null });
});

test("an export is capped, returns CSV, and is itself audited", async () => {
  const f = await fixture();
  const result = await f.rpc.execute(owner, { action: "export", query: {} });
  expect(result.type).toBe("csv");
  const audited = await f.audit.query(owner, { limit: 1 });
  expect(audited[0]).toMatchObject({ action: "audit.export", initiator: { kind: "person" } });
  await expect(f.audit.exportEntries(owner, { limit: 5001 })).rejects.toMatchObject({
    code: "SONG_RUN_AUDIT_INVALID",
  });
});

test("a denied owner reads nothing and writes no export row", async () => {
  const f = await fixture();
  await expect(
    f.rpc.execute({ ownerAllowed: () => false }, { action: "export", query: {} }),
  ).rejects.toMatchObject({ code: "SONG_RUN_AUDIT_DENIED" });
  expect(await f.audit.query(owner, {})).toHaveLength(5);
});

test("the raw-frame gate checks authority before parsing the payload", () => {
  const sent: unknown[] = [];
  const frame = {
    type: "session",
    message: { type: "song.run-audit.request", requestId: "r1", request: "junk" },
  };
  const emit = (message: unknown) => void sent.push(message);
  expect(rejectBotsRunAuditFrame(frame, { ownerAllowed: () => false, emit })).toBe(true);
  expect(rejectBotsRunAuditFrame(frame, { ownerAllowed: () => true, emit })).toBe(true);
  expect(sent).toMatchObject([
    { payload: { code: "SONG_RUN_AUDIT_DENIED" } },
    { payload: { code: "SONG_RUN_AUDIT_INVALID" } },
  ]);
  const valid = {
    ...frame,
    message: { ...frame.message, request: { action: "query", query: {} } },
  };
  expect(rejectBotsRunAuditFrame(valid, { ownerAllowed: () => true, emit })).toBe(false);
  expect(rejectBotsRunAuditFrame({ type: "ping" }, { ownerAllowed: () => false, emit })).toBe(
    false,
  );
});
