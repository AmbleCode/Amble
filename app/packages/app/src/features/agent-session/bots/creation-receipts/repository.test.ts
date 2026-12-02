import { expect, it, vi } from "vitest";
import { createBotsCreationReceipts } from "./repository";
import { observeSavedBotsCreationBindings } from "./observer";
import { createDotsRepository, DOTS_STORAGE_KEY } from "../repository";
import { emptyDotsData } from "../model";

const receipt = {
  draftId: "draft",
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
  lifecycle: "sent" as const,
};
function memory() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: vi.fn(async (key: string) => values.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      values.delete(key);
    }),
  };
}
const chat = () => ({
  draftId: "draft",
  dotId: "dot",
  pageId: null,
  title: "Saved draft",
  createdAt: 1,
  serverId: null,
  workspaceId: null,
  agentId: null,
});
async function settle() {
  for (let step = 0; step < 30; step++) await Promise.resolve();
}

it("recovers the exact background result after a restart without a create-flow entry", async () => {
  const storage = memory();
  await createBotsCreationReceipts(storage).save(receipt);
  storage.values.set(DOTS_STORAGE_KEY, JSON.stringify({ ...emptyDotsData(), chats: [chat()] }));
  const repository = createDotsRepository(storage);
  const restarted = createBotsCreationReceipts(storage);
  const onError = vi.fn();
  const stop = observeSavedBotsCreationBindings(repository, restarted, onError);
  await repository.load();
  await settle();
  await repository.flush();
  await settle();
  expect(repository.getSnapshot().data.chats[0]).toMatchObject({
    draftId: "draft",
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
  });
  expect(JSON.parse(storage.values.get(DOTS_STORAGE_KEY)!).chats[0].agentId).toBe("agent");
  expect(storage.removeItem).toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
  stop();
});

it("never replaces the same draft receipt with another host or agent", async () => {
  const storage = memory();
  const repository = createBotsCreationReceipts(storage);
  await repository.save(receipt);
  await expect(repository.save({ ...receipt, serverId: "other" })).rejects.toThrow(
    "SONG_CREATION_RECEIPT_CONFLICT",
  );
  await expect(repository.save({ ...receipt, agentId: "other" })).rejects.toThrow(
    "SONG_CREATION_RECEIPT_CONFLICT",
  );
  expect(repository.getState().pendingByDraftId.draft).toEqual(receipt);
});

it("retains a result through failed binding persistence and saved-version reload", async () => {
  const storage = memory();
  storage.values.set(DOTS_STORAGE_KEY, JSON.stringify({ ...emptyDotsData(), chats: [chat()] }));
  const repository = createDotsRepository(storage);
  await repository.load();
  const receipts = createBotsCreationReceipts(storage);
  await receipts.save(receipt);
  const write = storage.setItem.getMockImplementation()!;
  storage.setItem.mockImplementation(async (key, value) => {
    if (key === DOTS_STORAGE_KEY) throw new Error("disk");
    await write(key, value);
  });
  const stop = observeSavedBotsCreationBindings(repository, receipts, vi.fn());
  await settle();
  await repository.flush();
  await settle();
  expect(repository.getSnapshot().status).toBe("error");
  expect(storage.removeItem).not.toHaveBeenCalled();
  expect(receipts.getState().pendingByDraftId.draft).toEqual(receipt);
  storage.setItem.mockImplementation(write);
  await repository.reloadSaved();
  await settle();
  await repository.flush();
  await settle();
  expect(repository.getSnapshot().data.chats[0].agentId).toBe("agent");
  expect(storage.removeItem).toHaveBeenCalled();
  stop();
});

it("never acknowledges a receipt for a different saved canonical binding", async () => {
  const storage = memory();
  storage.values.set(
    DOTS_STORAGE_KEY,
    JSON.stringify({
      ...emptyDotsData(),
      chats: [{ ...chat(), serverId: "other", workspaceId: "workspace", agentId: "agent" }],
    }),
  );
  const repository = createDotsRepository(storage);
  await repository.load();
  const receipts = createBotsCreationReceipts(storage);
  await receipts.save(receipt);
  const stop = observeSavedBotsCreationBindings(repository, receipts, vi.fn());
  await settle();
  expect(storage.removeItem).not.toHaveBeenCalled();
  expect(repository.getSnapshot().data.chats[0].serverId).toBe("other");
  stop();
});

it("fails an unpersisted receipt before advertising completion", async () => {
  const storage = memory();
  storage.setItem.mockRejectedValue(new Error("disk"));
  const repository = createBotsCreationReceipts(storage);
  await expect(repository.save(receipt)).rejects.toThrow("disk");
  expect(repository.getState().pendingByDraftId).toEqual({});
});
