import { expect, test, vi } from "vitest";
import { createVoiceReceiptWriter, createVoiceReceiptAuthority } from "./receipt-writer.js";
import type { VoiceCallReceipt } from "./voice-session.js";

const receipt: VoiceCallReceipt = {
  id: "call-one",
  agentId: "agent-one",
  workspaceId: "workspace-one",
  startedAt: 1000,
  endedAt: 4200,
  status: "ended",
};

test("serializes same-id retries and records host metadata without a provider or transcript copy", async () => {
  const rows: Array<{ item: { type: string; message: string } }> = [];
  const append = vi.fn(async (_id, item) => {
    rows.push({ item });
  });
  const record = createVoiceReceiptWriter({
    authorize: async () => true,
    read: async () => rows,
    append,
  });
  await Promise.all([record(receipt), record(receipt)]);
  expect(append).toHaveBeenCalledOnce();
  expect(append).toHaveBeenCalledWith(
    "agent-one",
    expect.objectContaining({ type: "notification", level: "info" }),
  );
  expect(rows[0].item.message).toContain("duration 3s");
  expect(rows[0].item.message).toContain("[voice-call:call-one:ended]");
});

test("recovers a committed append whose acknowledgement was lost without repeating it", async () => {
  const rows: Array<{ item: { type: string; message: string } }> = [];
  const append = vi.fn(async (_id, item) => {
    rows.push({ item });
    throw new Error("Lost acknowledgement");
  });
  const record = createVoiceReceiptWriter({
    authorize: async () => true,
    read: async () => rows,
    append,
  });
  await expect(record(receipt)).rejects.toThrow("Lost acknowledgement");
  await record(receipt);
  expect(append).toHaveBeenCalledOnce();
});

test("denies before reading and rechecks authority after an awaited read", async () => {
  let allowed = false;
  const append = vi.fn();
  const read = vi.fn(async () => {
    allowed = false;
    return [];
  });
  const record = createVoiceReceiptWriter({ authorize: async () => allowed, read, append });
  await expect(record(receipt)).rejects.toThrow("VOICE_RECEIPT_DENIED");
  expect(read).not.toHaveBeenCalled();
  allowed = true;
  await expect(record(receipt)).rejects.toThrow("VOICE_RECEIPT_DENIED");
  expect(read).toHaveBeenCalledOnce();
  expect(append).not.toHaveBeenCalled();
});

test("retains original scope while queued and treats a changed same-id receipt as a conflict", async () => {
  const rows: Array<{ item: { type: string; message: string } }> = [];
  const authorize = vi.fn(async () => true);
  const record = createVoiceReceiptWriter({
    authorize,
    read: async () => rows,
    append: async (_id, item) => {
      rows.push({ item });
    },
  });
  const mutable = { ...receipt };
  const pending = record(mutable);
  mutable.agentId = "new-agent";
  await pending;
  expect(authorize).toHaveBeenCalledWith(expect.objectContaining({ agentId: "agent-one" }));
  await expect(record({ ...receipt, endedAt: 5200 })).rejects.toThrow("VOICE_RECEIPT_CONFLICT");
  expect(rows).toHaveLength(1);
});

test("started and interrupted receipts are distinct; malformed metadata never reaches storage", async () => {
  const rows: Array<{ item: { type: string; message: string } }> = [];
  const authorize = vi.fn(async () => true);
  const record = createVoiceReceiptWriter({
    authorize,
    read: async () => rows,
    append: async (_id, item) => {
      rows.push({ item });
    },
  });
  await record({ ...receipt, status: "started", endedAt: null });
  await record({ ...receipt, status: "interrupted" });
  expect(rows).toHaveLength(2);
  const calls = authorize.mock.calls.length;
  await expect(record({ ...receipt, endedAt: 100 })).rejects.toThrow("VOICE_RECEIPT_INVALID");
  expect(authorize).toHaveBeenCalledTimes(calls);
});

test("receipt authority remains exact across workspace/owner replacement, archive and current revocation", async () => {
  let allowed = true;
  let active = true;
  let workspace = true;
  let scope = { workspaceId: "workspace-one", ownerKey: "owner-one" };
  const authorize = createVoiceReceiptAuthority({
    allowed: () => allowed,
    scope: () => scope,
    storedActive: async () => active,
    workspaceCurrent: async () => workspace,
    agentAllowed: async () => true,
  });
  expect(await authorize(receipt)).toBe(true);
  scope = { ...scope, workspaceId: "workspace-two" };
  expect(await authorize(receipt)).toBe(false);
  scope = { ...scope, workspaceId: "workspace-one" };
  active = false;
  expect(await authorize(receipt)).toBe(false);
  active = true;
  workspace = false;
  expect(await authorize(receipt)).toBe(false);
  workspace = true;
  allowed = false;
  expect(await authorize(receipt)).toBe(false);
});

test("an awaited project/resource check cannot transfer a receipt to a new owner", async () => {
  let scope = { workspaceId: "workspace-one", ownerKey: "owner-one" };
  const authorize = createVoiceReceiptAuthority({
    allowed: () => true,
    scope: () => scope,
    storedActive: async () => true,
    workspaceCurrent: async () => true,
    agentAllowed: async () => {
      scope = { ...scope, ownerKey: "owner-two" };
      return true;
    },
  });
  expect(await authorize(receipt)).toBe(false);
});
