import { expect, test, vi } from "vitest";
import { BotsAccountSpecialistsService } from "./account.js";

const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const publish = {
  action: "publish",
  id: "new-agent",
  requestId: "create",
  expectedRevision: 0,
  name: "Researcher",
  instructions: "Draft helpful replies.",
  minimumRole: "owner",
  projectId: null,
} as const;

test("account default is scoped to verified same-account admission, not every connected Owner", async () => {
  let owner = userA;
  const saved = new Map<string, unknown>();
  const persistence = vi.fn((userId: string) => ({
    load: async () => saved.get(userId) ?? null,
    save: async (state: unknown) => {
      saved.set(userId, state);
    },
  }));
  const service = new BotsAccountSpecialistsService({
    ownerAccountId: () => owner,
    allowsCaller: (caller, userId) => caller === `account:${userId}`,
    persistence,
  });
  const access = (callerId: string) => ({ callerId, current: () => true });
  expect(service.available("manually-paired-owner")).toBe(false);
  for (const caller of ["manually-paired-owner", "developer", `account:${userB}`])
    await expect(service.execute(access(caller), userA, { action: "list" })).rejects.toThrow(
      "SONG_SPECIALISTS_DENIED",
    );
  expect(persistence).not.toHaveBeenCalled();
  await service.execute(access(`account:${userA}`), userA, publish);
  expect(
    (await service.execute(access(`account:${userA}`), userA, { action: "list" })).records[0]?.name,
  ).toBe("Researcher");
  owner = userB;
  expect(
    (await service.execute(access(`account:${userB}`), userB, { action: "list" })).records,
  ).toEqual([]);
  await expect(
    service.execute(access(`account:${userA}`), userA, { action: "list" }),
  ).rejects.toThrow("SONG_SPECIALISTS_DENIED");
  owner = userA;
  expect(
    (await service.execute(access(`account:${userA}`), userA, { action: "list" })).records,
  ).toHaveLength(1);
  await expect(
    service.execute(access(`account:${userA}`), userA, {
      ...publish,
      minimumRole: "developer",
      projectId: "project",
    }),
  ).rejects.toThrow("SONG_SPECIALISTS_INVALID");
});

test("account replacement or revocation during persistence suppresses content", async () => {
  let current = true;
  let finish!: (value: unknown) => void;
  const save = vi.fn();
  const service = new BotsAccountSpecialistsService({
    ownerAccountId: () => userA,
    allowsCaller: () => current,
    persistence: () => ({
      load: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      save,
    }),
  });
  const pending = service.execute(
    { callerId: "account-owner", current: () => current },
    userA,
    publish,
  );
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  current = false;
  finish(null);
  await expect(pending).rejects.toThrow("SONG_SPECIALISTS_DENIED");
  expect(save).not.toHaveBeenCalled();
});
