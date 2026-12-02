import { expect, test, vi } from "vitest";
import { createBotsCreationCheckpoints } from "./checkpoint";
import { createBotsCreationReceipts } from "./repository";

const completion = {
  draftId: "draft",
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
  lifecycle: "sent" as const,
};
function fixture() {
  const data = new Map<string, string>();
  const storage = {
    getItem: vi.fn(async (key: string) => data.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  };
  const receipts = createBotsCreationReceipts(storage);
  const pending = vi.fn();
  return {
    storage,
    receipts,
    pending,
    checkpoints: createBotsCreationCheckpoints(storage, receipts, pending),
  };
}

test("ordinary creation without a draft ID has no Bots storage prerequisite", async () => {
  const f = fixture();
  await expect(f.checkpoints.complete({ ...completion, draftId: undefined })).resolves.toBe(
    "untracked",
  );
  expect(f.storage.getItem).not.toHaveBeenCalled();
  expect(f.pending).not.toHaveBeenCalled();
});

test("an ordinary known-success result stays successful if optional marker lookup fails", async () => {
  const f = fixture();
  f.storage.getItem.mockRejectedValue(new Error("disk"));
  await expect(f.checkpoints.complete(completion)).resolves.toBe("untracked");
  expect(f.receipts.getState().pendingByDraftId).toEqual({});
});

test("failed Bots persistence keeps the exact known result and retries bookkeeping only", async () => {
  const f = fixture();
  const write = f.storage.setItem.getMockImplementation()!;
  f.storage.setItem.mockRejectedValue(new Error("disk"));
  await expect(f.checkpoints.complete({ ...completion, required: true })).resolves.toBe("pending");
  expect(f.receipts.getState().pendingByDraftId.draft).toEqual(completion);
  expect(f.pending).toHaveBeenCalledOnce();
  f.storage.setItem.mockImplementation(write);
  await expect(f.checkpoints.complete({ ...completion, required: true })).resolves.toBe("saved");
  expect(f.receipts.getState().pendingByDraftId.draft).toEqual(completion);
});

test("device-only prepared Bots chats retain known results even when marker reads later fail", async () => {
  const f = fixture();
  await f.checkpoints.prepare("draft", "dot");
  f.storage.getItem.mockRejectedValue(new Error("disk"));
  await expect(f.checkpoints.complete(completion)).resolves.toBe("pending");
  expect(f.receipts.getState().pendingByDraftId.draft).toEqual(completion);
});

test("restart recovers valid origin metadata but corrupt marker cannot fail a known ordinary creation", async () => {
  const f = fixture();
  await f.checkpoints.prepare("draft", "dot");
  const restarted = createBotsCreationCheckpoints(f.storage, f.receipts, f.pending);
  await expect(restarted.complete(completion)).resolves.toBe("saved");
  f.storage.getItem.mockResolvedValue("invalid local bytes");
  await expect(
    createBotsCreationCheckpoints(f.storage, f.receipts, f.pending).complete({
      ...completion,
      draftId: "other",
    }),
  ).resolves.toBe("untracked");
});
