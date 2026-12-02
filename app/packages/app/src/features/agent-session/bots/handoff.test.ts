import { expect, test, vi } from "vitest";
import { prepareDotChat } from "./handoff";

const dot = {
  id: "d",
  name: "Writer",
  instructions: "",
  spaceId: null,
  profileBinding: { serverId: "host", profileId: "profile" },
};

test("the task stays exact while specialist guidance and Source remain background context", async () => {
  const saveDraft = vi.fn();
  await prepareDotChat(
    {
      dot: { ...dot, profileBinding: null, instructions: "Cite sources." },
      task: "  Compare these options\n\nTask:\nKeep this text  ",
      source: "https://example.com/report",
    },
    { createId: () => "draft", saveDraft, recordDraft: vi.fn(), openDraft: vi.fn() },
  );
  expect(saveDraft).toHaveBeenCalledWith({
    draftId: "draft",
    text: "Compare these options\n\nTask:\nKeep this text",
    instructions: expect.stringContaining("Cite sources."),
  });
  expect(saveDraft.mock.calls[0][0].instructions).toContain("https://example.com/report");
  expect(saveDraft.mock.calls[0][0].instructions).not.toContain("Compare these options");
});

test("an explicit model is checkpointed before the draft without creating or applying a profile", async () => {
  const binding = { serverId: "other-host", provider: "custom-provider", model: "chosen/model" };
  const effects: string[] = [];
  const prepareProfile = vi.fn();
  await prepareDotChat(
    { dot: { ...dot, modelBinding: binding }, task: "Write" },
    {
      createId: () => "model-draft",
      saveSong: () => {
        effects.push("song");
      },
      prepareModel: (draftId, model) => {
        expect(draftId).toBe("model-draft");
        expect(model).toEqual(binding);
        effects.push("model");
      },
      prepareProfile,
      saveDraft: () => {
        effects.push("draft");
      },
      recordDraft: () => {
        effects.push("record");
      },
      openDraft: () => {
        effects.push("open");
      },
    },
  );
  expect(effects).toEqual(["song", "model", "draft", "record", "open"]);
  expect(prepareProfile).not.toHaveBeenCalled();
});

test.each([true, false])(
  "unavailable or failed model checkpoint never falls back or opens a draft (adapter=%s)",
  async (adapter) => {
    const saveDraft = vi.fn(),
      recordDraft = vi.fn(),
      openDraft = vi.fn();
    await expect(
      prepareDotChat(
        {
          dot: { ...dot, modelBinding: { serverId: "h", provider: "p", model: "m" } },
          task: "Write",
        },
        {
          createId: () => "draft",
          ...(adapter
            ? {
                prepareModel: async () => {
                  throw new Error("DOTS_MODEL_UNAVAILABLE");
                },
              }
            : {}),
          saveDraft,
          recordDraft,
          openDraft,
        },
      ),
    ).rejects.toThrow("DOTS_MODEL_UNAVAILABLE");
    expect(saveDraft).not.toHaveBeenCalled();
    expect(recordDraft).not.toHaveBeenCalled();
    expect(openDraft).not.toHaveBeenCalled();
  },
);
test("checkpoints Bots, policy and profile intent before saving, recording and opening the unsent draft", async () => {
  const effects: string[] = [];
  await prepareDotChat(
    { dot, task: "Write" },
    {
      createId: () => "draft",
      saveSong: async () => {
        effects.push("save-song");
      },
      preparePolicy: async (draftId) => {
        expect(draftId).toBe("draft");
        effects.push("policy");
      },
      prepareProfile: async (draftId, binding) => {
        expect(draftId).toBe("draft");
        expect(binding).toEqual(dot.profileBinding);
        effects.push("profile");
      },
      saveDraft: async () => {
        effects.push("draft");
      },
      recordDraft: async () => {
        effects.push("record");
      },
      openDraft: () => {
        effects.push("open");
      },
    },
  );
  expect(effects).toEqual(["save-song", "policy", "profile", "draft", "record", "open"]);
});
test("an unnamed specialist still prepares its unsent composer draft", async () => {
  const saveDraft = vi.fn();
  const recordDraft = vi.fn();
  await prepareDotChat(
    {
      dot: { ...dot, name: "   ", profileBinding: null },
      task: "",
      allowEmptyTask: true,
      allowUnnamedDot: true,
    },
    { createId: () => "draft", saveDraft, recordDraft, openDraft: vi.fn() },
  );
  expect(saveDraft).toHaveBeenCalledWith({
    draftId: "draft",
    text: "",
    instructions: "",
  });
  expect(recordDraft).toHaveBeenCalledExactlyOnceWith("draft");
});

test("a failed immutable policy checkpoint never saves, records or opens a composer draft", async () => {
  const saveDraft = vi.fn();
  const recordDraft = vi.fn();
  const openDraft = vi.fn();
  const prepareProfile = vi.fn();
  await expect(
    prepareDotChat(
      { dot, task: "Write" },
      {
        createId: () => "draft",
        saveSong: async () => {},
        preparePolicy: async () => {
          throw new Error("SONG_DRAFT_POLICY_UNAVAILABLE");
        },
        prepareProfile,
        saveDraft,
        recordDraft,
        openDraft,
      },
    ),
  ).rejects.toThrow("SONG_DRAFT_POLICY_UNAVAILABLE");
  expect(prepareProfile).not.toHaveBeenCalled();
  expect(saveDraft).not.toHaveBeenCalled();
  expect(recordDraft).not.toHaveBeenCalled();
  expect(openDraft).not.toHaveBeenCalled();
});
test("failed Bots checkpoint or unavailable saved profile never opens or records a draft", async () => {
  const ops = {
    createId: () => "draft",
    saveSong: vi.fn(async () => {
      throw new Error("DOTS_SAVE_REQUIRED");
    }),
    saveDraft: vi.fn(),
    recordDraft: vi.fn(),
    openDraft: vi.fn(),
  };
  await expect(prepareDotChat({ dot, task: "Write" }, ops)).rejects.toThrow("DOTS_SAVE_REQUIRED");
  expect(ops.saveDraft).not.toHaveBeenCalled();
  await expect(
    prepareDotChat({ dot, task: "Write" }, { ...ops, saveSong: async () => {} }),
  ).rejects.toThrow("DOTS_PROFILE_UNAVAILABLE");
  expect(ops.recordDraft).not.toHaveBeenCalled();
  expect(ops.openDraft).not.toHaveBeenCalled();
});
