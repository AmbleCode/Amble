import { expect, test, vi } from "vitest";
import { draftProfileSetup, makeDraftModelIntent, makeDraftProfileIntent } from "./model";
import { createDraftProfileIntentRepository } from "./repository";

function fixture() {
  const values = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
  return { storage, values, repository: createDraftProfileIntentRepository(storage) };
}
const intent = () =>
  makeDraftProfileIntent({
    draftId: "draft-one",
    serverId: "host-one",
    profile: {
      id: "profile-one",
      name: "Writer",
      provider: "codex",
      model: "model-one",
      notes: "This is not a prompt",
      featureValues: { tools: false },
    },
  });

test("direct model choices restore exact launch settings without a synthetic profile or global changes", async () => {
  const { repository, storage } = fixture();
  const direct = makeDraftModelIntent({
    draftId: "model-draft",
    serverId: "model-host",
    provider: "custom-provider",
    model: "chosen/model",
  });
  await repository.save(direct);
  const restarted = createDraftProfileIntentRepository(storage);
  const saved = await restarted.load("model-draft");
  expect(saved?.profileId).toBeNull();
  expect(draftProfileSetup(saved!, "model-draft", "model-host")).toEqual({
    provider: "custom-provider",
    cwd: "",
    model: "chosen/model",
    modeId: null,
    thinkingOptionId: null,
    providerOptions: {},
  });
  expect(() => draftProfileSetup(saved!, "model-draft", "another-host")).toThrow(
    "AGENT_PROFILE_DRAFT_SCOPE_MISMATCH",
  );
  await expect(repository.save({ ...direct, model: "replacement" })).rejects.toThrow(
    "AGENT_PROFILE_DRAFT_CONFLICT",
  );
  expect((await restarted.load("model-draft"))?.model).toBe("chosen/model");
  expect(storage.setItem).toHaveBeenCalledOnce();
});

test("direct model defaults and bounds retain the existing profile intent format", () => {
  expect(
    makeDraftModelIntent({ draftId: "d", serverId: "h", provider: "managed", model: "" }).model,
  ).toBeNull();
  expect(() =>
    makeDraftModelIntent({ draftId: "d", serverId: "h", provider: " ", model: "m" }),
  ).toThrow("AGENT_PROFILE_DRAFT_INVALID");
  expect(() =>
    makeDraftModelIntent({ draftId: "d", serverId: "h", provider: "p", model: "m".repeat(1001) }),
  ).toThrow();
  expect(intent().profileId).toBe("profile-one");
});

test("restores an exact per-draft profile without copying notes or changing global settings", async () => {
  const { repository, storage } = fixture();
  const initial = intent();
  await repository.save(initial);
  const restarted = createDraftProfileIntentRepository(storage);
  const restored = await restarted.load("draft-one");
  expect(restored).toEqual(initial);
  expect(restored).not.toHaveProperty("notes");
  expect(draftProfileSetup(restored!, "draft-one", "host-one")).toEqual({
    provider: "codex",
    cwd: "",
    model: "model-one",
    modeId: null,
    thinkingOptionId: null,
    providerOptions: { tools: false },
  });
});

test("keeps unrelated draft intents separate and requires explicit discard to replace one", async () => {
  const { repository } = fixture();
  await repository.save(intent());
  await repository.save({ ...intent(), draftId: "draft-two", serverId: "host-two" });
  await expect(repository.save({ ...intent(), model: "different" })).rejects.toThrow(
    "AGENT_PROFILE_DRAFT_CONFLICT",
  );
  expect((await repository.load("draft-two"))?.serverId).toBe("host-two");
  await repository.clear("draft-one");
  await repository.save({ ...intent(), model: "different" });
  expect((await repository.load("draft-one"))?.model).toBe("different");
});

test("denies applying an intent to another host or draft and retains malformed stored bytes", async () => {
  const { repository, values } = fixture();
  expect(() => draftProfileSetup(intent(), "draft-one", "host-two")).toThrow(
    "AGENT_PROFILE_DRAFT_SCOPE_MISMATCH",
  );
  expect(() => draftProfileSetup(intent(), "draft-two", "host-one")).toThrow(
    "AGENT_PROFILE_DRAFT_SCOPE_MISMATCH",
  );
  const key = "amble-agent-profile-draft-v1:draft-one";
  values.set(key, "{broken");
  await expect(repository.load("draft-one")).rejects.toThrow();
  expect(values.get(key)).toBe("{broken");
});

test("does not claim a recoverable checkpoint after a failed write", async () => {
  const { repository, storage } = fixture();
  storage.setItem.mockRejectedValueOnce(new Error("disk unavailable"));
  await expect(repository.save(intent())).rejects.toThrow("disk unavailable");
  expect(await repository.load("draft-one")).toBeNull();
  await repository.save(intent());
  expect(await repository.load("draft-one")).toEqual(intent());
});

test("bounds persisted launch settings before any write", async () => {
  const { repository, storage } = fixture();
  await expect(
    repository.save({ ...intent(), featureValues: { huge: "x".repeat(70000) } }),
  ).rejects.toThrow("AGENT_PROFILE_DRAFT_LIMIT");
  expect(storage.setItem).not.toHaveBeenCalled();
});

test("concurrent same-draft choices cannot silently replace the first saved intent", async () => {
  const { repository, storage } = fixture();
  const second = createDraftProfileIntentRepository(storage);
  const results = await Promise.allSettled([
    repository.save(intent()),
    second.save({ ...intent(), model: "other-model" }),
  ]);
  expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
  expect((await repository.load("draft-one"))?.model).toBe("model-one");
  expect(storage.setItem).toHaveBeenCalledOnce();
});
