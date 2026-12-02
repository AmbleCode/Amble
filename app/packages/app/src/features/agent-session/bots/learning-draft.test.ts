import { expect, it, vi } from "vitest";
import { prepareBotsLearningDraft, type BotsLearningDraftPorts } from "./learning-draft";
import { emptyDotsData, type DotsData } from "./model";

function fixture() {
  const target = {
    dotId: "dot",
    draftId: "source-draft",
    serverId: "computer",
    workspaceId: "workspace",
    agentId: "source-agent",
  };
  const data: DotsData = {
    ...emptyDotsData(),
    spaces: [
      {
        id: "same",
        name: "Shared",
        description: "",
        hostBinding: { serverId: "computer", spaceId: "remote" },
      },
      {
        id: "other",
        name: "Other computer",
        description: "",
        hostBinding: { serverId: "different", spaceId: "different-remote" },
      },
      { id: "private", name: "Private device notes", description: "" },
    ],
    dots: [
      {
        id: "dot",
        name: "Researcher",
        instructions: "Source role",
        spaceId: "other",
        authorizedSpaceIds: ["same", "other", "private"],
        modelBinding: { serverId: "computer", provider: "chosen", model: "source-model" },
        profileBinding: { serverId: "computer", profileId: "source-profile" },
      },
    ],
    tasks: { dot: "Preserve my current task" },
    chats: [{ ...target, pageId: null, title: "Source", createdAt: 1 }],
  };
  let current = true;
  const effects: string[] = [];
  const ports: BotsLearningDraftPorts = {
    saveSong: vi.fn(async () => {
      effects.push("song");
    }),
    createId: () => "learning-draft",
    prepareCreation: vi.fn(async () => {
      effects.push("creation");
    }),
    savePolicy: vi.fn(async () => {
      effects.push("policy");
    }),
    saveDraft: vi.fn(async () => {
      effects.push("draft");
    }),
    recordDraft: vi.fn(async () => {
      effects.push("record");
    }),
    openDraft: vi.fn(() => {
      effects.push("open");
    }),
    isCurrent: () => current,
  };
  return {
    data,
    target,
    ports,
    effects,
    stale: () => {
      current = false;
    },
  };
}
it("prepares an independent unsent model choice with minimum first-send learning intent and exact source-host Spaces", async () => {
  const f = fixture();
  const original = JSON.stringify(f.data);
  expect(
    await prepareBotsLearningDraft(
      { data: f.data, target: f.target, task: "Distill reviewed evidence" },
      f.ports,
    ),
  ).toBe("learning-draft");
  expect(f.effects).toEqual(["song", "creation", "policy", "draft", "record", "open"]);
  expect(f.ports.savePolicy).toHaveBeenCalledWith({
    version: 1,
    draftId: "learning-draft",
    dotId: "dot",
    dotName: "Researcher",
    spaces: [{ localId: "same", serverId: "computer", spaceId: "remote", name: "Shared" }],
    defaultLocalSpaceId: null,
    managedConnections: false,
    policy: { learning: true, memory: false, research: false, skillDelivery: false },
  });
  expect(f.ports.openDraft).toHaveBeenCalledWith("learning-draft", "computer");
  expect(f.ports.saveDraft).toHaveBeenCalledWith({
    draftId: "learning-draft",
    text: "Distill reviewed evidence",
    instructions: expect.stringContaining("Specialist: Researcher"),
  });
  expect(JSON.stringify(f.data)).toBe(original);
});
it("a failed immutable checkpoint never writes/opens a draft or changes the source task", async () => {
  const f = fixture();
  f.ports.savePolicy = vi.fn(async () => {
    throw Error("SONG_DRAFT_POLICY_UNAVAILABLE");
  });
  await expect(
    prepareBotsLearningDraft({ data: f.data, target: f.target, task: "Distill" }, f.ports),
  ).rejects.toThrow("SONG_DRAFT_POLICY_UNAVAILABLE");
  expect(f.ports.saveDraft).not.toHaveBeenCalled();
  expect(f.ports.recordDraft).not.toHaveBeenCalled();
  expect(f.ports.openDraft).not.toHaveBeenCalled();
  expect(f.data.tasks.dot).toBe("Preserve my current task");
});
it("late target changes stop preparation before downstream writes or navigation", async () => {
  const f = fixture();
  f.ports.saveSong = vi.fn(async () => {
    f.stale();
  });
  await expect(
    prepareBotsLearningDraft({ data: f.data, target: f.target, task: "Distill" }, f.ports),
  ).rejects.toThrow("SONG_LEARNING_TARGET_CHANGED");
  expect(f.ports.prepareCreation).not.toHaveBeenCalled();
  const g = fixture();
  g.ports.recordDraft = vi.fn(async () => {
    g.stale();
  });
  await expect(
    prepareBotsLearningDraft({ data: g.data, target: g.target, task: "Distill" }, g.ports),
  ).rejects.toThrow("SONG_LEARNING_TARGET_CHANGED");
  expect(g.ports.openDraft).not.toHaveBeenCalled();
});
it("does not fabricate a workspace or grant access when the exact source target/host/linked Space is unavailable", async () => {
  const f = fixture();
  await expect(
    prepareBotsLearningDraft(
      { data: f.data, target: { ...f.target, workspaceId: "foreign" }, task: "Distill" },
      f.ports,
    ),
  ).rejects.toThrow("SONG_LEARNING_TARGET_CHANGED");
  const g = fixture();
  g.data.spaces = [];
  await expect(
    prepareBotsLearningDraft({ data: g.data, target: g.target, task: "Distill" }, g.ports),
  ).rejects.toThrow("SONG_CREATION_HOST_LINK_REQUIRED");
  expect(f.ports.saveSong).not.toHaveBeenCalled();
  expect(g.ports.saveSong).not.toHaveBeenCalled();
});
