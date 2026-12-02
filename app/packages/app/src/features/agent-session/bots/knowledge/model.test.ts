import { describe, expect, it, vi } from "vitest";

// The combobox pulls @floating-ui/react-native, which requires the native react-native entry.
vi.mock("@/components/ui/combobox", () => ({ Combobox: () => null, ComboboxItem: () => null }));
import type {
  SongKnowledgeResult,
  SongKnowledgeSnapshot,
  SongResearchCapture,
} from "@getpaseo/protocol/song-knowledge";
import {
  createBotsKnowledgeModel,
  researchCaptureMarkdown,
  stageBotsMemoryInProjectBrief,
  reviewBotsProjectMemory,
} from "./model";
import { openProjectMemory } from "@/features/knowledge-and-memory/project-memory";

const target = {
  serverId: "computer",
  workspaceId: "workspace",
  agentId: "agent",
  draftId: "draft",
  dotId: "dot",
};
const origin = {
  agentId: "agent",
  dotId: "dot",
  bindingRevision: 1,
  pageBindingRevision: 1,
  enrollmentId: "enrollment",
  createdAt: 100,
  method: "agent-reported" as const,
};
const snapshot = (): SongKnowledgeSnapshot => ({
  generation: 0,
  binding: null,
  latestCapture: null,
  archive: [],
  memories: [],
  proposals: [],
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("Bots knowledge client state", () => {
  it("retains an uncertain exact mutation and only retries those arguments without an automatic send", async () => {
    const request = vi.fn(
      async (_serverId: string, input: { action: string }): Promise<SongKnowledgeResult> => {
        if (input.action === "save_memory") throw new Error("SONG_KNOWLEDGE_UNAVAILABLE");
        return { type: "snapshot", snapshot: snapshot() };
      },
    );
    const model = createBotsKnowledgeModel(target, { request, isCurrent: () => true });
    const memory = {
      action: "save_memory" as const,
      agentId: "agent",
      generation: 0,
      memoryId: "memory",
      expectedRevision: 0,
      title: "T",
      text: "Draft",
      enabled: true,
    };
    await model.execute(memory);
    expect(model.getSnapshot().pending).toEqual(memory);
    await model.execute({ ...memory, text: "Changed" });
    expect(request).toHaveBeenCalledTimes(1);
    await model.retry();
    expect(request).toHaveBeenNthCalledWith(2, "computer", memory);
    expect(model.getSnapshot().pending).toEqual(memory);
  });

  it("discards late old-scope data and returns no context after closing or changing selection", async () => {
    const wait = deferred<SongKnowledgeResult>();
    let current = true;
    const model = createBotsKnowledgeModel(target, {
      request: async () => wait.promise,
      isCurrent: () => current,
    });
    const pending = model.refresh();
    current = false;
    model.setActive(false);
    wait.resolve({ type: "snapshot", snapshot: snapshot() });
    await pending;
    expect(model.getSnapshot().snapshot).toBeNull();
    const context = deferred<SongKnowledgeResult>();
    current = true;
    const other = createBotsKnowledgeModel(target, {
      request: async () => context.promise,
      isCurrent: () => current,
    });
    const recall = other.execute({ action: "recall_memories", agentId: "agent", memoryIds: ["m"] });
    current = false;
    context.resolve({ type: "context", text: "Old context" });
    expect(await recall).toBeNull();
  });

  it("retains the exact memory identity and generation across hidden/offline activation without replaying it", async () => {
    let generation = 4;
    const request = vi.fn(
      async (
        _server: string,
        input: { action: string; generation?: number },
      ): Promise<SongKnowledgeResult> => {
        if (input.action === "snapshot")
          return { type: "snapshot", snapshot: { ...snapshot(), generation } };
        throw new Error(
          input.generation !== generation ? "SONG_KNOWLEDGE_RETIRED" : "SONG_KNOWLEDGE_UNAVAILABLE",
        );
      },
    );
    const model = createBotsKnowledgeModel(target, { request, isCurrent: () => true });
    await model.refresh();
    await model.execute({
      action: "save_memory",
      agentId: "agent",
      memoryId: "original-memory-id",
      expectedRevision: 0,
      title: "Unsent memory",
      text: "Preserve this exact draft.",
      enabled: true,
    });
    const pending = structuredClone(model.getSnapshot().pending);
    expect(pending).toMatchObject({ memoryId: "original-memory-id", generation: 4 });
    model.setActive(false);
    const count = request.mock.calls.length;
    await model.refresh();
    expect(request).toHaveBeenCalledTimes(count);
    generation = 5;
    model.setActive(true);
    await model.refresh();
    expect(model.getSnapshot().pending).toEqual(pending);
    expect(request.mock.calls.filter(([, input]) => input.action === "save_memory")).toHaveLength(
      1,
    );
    await model.retry();
    expect(request).toHaveBeenLastCalledWith("computer", pending);
    expect(model.getSnapshot().error).toBe("SONG_KNOWLEDGE_RETIRED");
    expect(model.getSnapshot().pending).toEqual(pending);
  });

  it("checks exact canonical identity and refuses a foreign returned specialist binding", async () => {
    const request = vi.fn(
      async (): Promise<SongKnowledgeResult> => ({
        type: "snapshot",
        snapshot: {
          ...snapshot(),
          binding: {
            agentId: "agent",
            dotId: "foreign",
            revision: 1,
            pageBindingRevision: 1,
            policy: { research: false, memory: false, learning: false, skillDelivery: false },
            enrollment: { id: "e", enabled: false, createdAt: 1, epoch: null, sequence: null },
          },
        },
      }),
    );
    const model = createBotsKnowledgeModel(target, { request, isCurrent: () => true });
    await model.refresh();
    expect(model.getSnapshot().snapshot).toBeNull();
    expect(model.getSnapshot().error).toBe("SONG_KNOWLEDGE_DENIED");
    await model.execute({ action: "snapshot", agentId: "foreign" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("exports actual query, status, provenance, brief, sources and limitations", () => {
    const capture: SongResearchCapture = {
      id: "c",
      requestId: "r",
      digest: "a".repeat(64),
      origin,
      archived: false,
      learningEligible: false,
      draft: {
        title: "Research brief",
        query: "The question",
        brief: "Partial findings",
        status: "partial",
        sources: [
          {
            title: "Original source",
            url: "https://example.com/source",
            excerpt: "Original excerpt",
          },
        ],
        limitations: ["One source failed"],
        errorCode: "SOURCE_FAILED",
      },
    };
    const output = researchCaptureMarkdown(capture);
    for (const text of [
      "The question",
      "partial",
      "Partial findings",
      "Original source",
      "https://example.com/source",
      "Original excerpt",
      "One source failed",
      "SOURCE_FAILED",
      "agent",
      capture.digest,
    ])
      expect(output).toContain(text);
  });

  it("stages memory through the existing project-brief draft without saving or overwriting a draft", async () => {
    const repository = { load: vi.fn(), save: vi.fn() };
    const model = openProjectMemory("/approved", repository);
    model.configure({ active: true, client: null, conversationId: "agent" });
    repository.load.mockResolvedValue({
      brief: {
        owner: "amble-project-brief",
        version: 1,
        recall: true,
        blockedConversations: [],
        decisions: [],
        documents: [],
      },
      revision: "revision",
      modifiedAt: "2026-10-18T12:00:00.000Z",
    });
    await model.load();
    const memory = {
      id: "m",
      title: "Reusable decision",
      text: "Keep explicit permission.",
      revision: 1,
      enabled: true,
      deleted: false,
      origin,
      updatedAt: 100,
    };
    expect(stageBotsMemoryInProjectBrief(memory, model)).toBe(true);
    expect(model.getState().draft.text).toContain("source conversation agent");
    expect(repository.save).not.toHaveBeenCalled();
    expect(stageBotsMemoryInProjectBrief({ ...memory, text: "Replace" }, model)).toBe(false);
    expect(model.getState().draft.text).toContain("Keep explicit permission.");
  });

  it("forwards the newly selected exact target to project review and preserves the former project draft", async () => {
    const repository = { load: vi.fn(), save: vi.fn() };
    const previousProject = openProjectMemory("/approved-old-checkout", repository);
    previousProject.configure({ active: true, client: null, conversationId: target.agentId });
    previousProject.setDraft({
      id: null,
      kind: "question",
      title: "Unfinished project draft",
      text: "Preserve this decision while selecting another conversation.",
    });
    const retainedDraft = { ...previousProject.getState().draft };
    const nextTarget = {
      serverId: "other-computer",
      workspaceId: "other-workspace",
      agentId: "other-agent",
      draftId: "other-draft",
      dotId: "dot",
    };
    const selectedTarget = { ...nextTarget };
    const memory = {
      id: "m",
      title: "Selected specialist memory",
      text: "Reviewed memory text",
      revision: 3,
      enabled: true,
      deleted: false,
      origin,
      updatedAt: 200,
    };
    const wait = deferred<void>();
    const reviewProjectMemory = vi.fn(async () => wait.promise);
    const reviewing = reviewBotsProjectMemory(nextTarget, memory, {
      reviewProjectMemory,
      projectMemory: previousProject,
    });
    nextTarget.workspaceId = "later-workspace";
    expect(reviewProjectMemory).toHaveBeenCalledWith(selectedTarget, memory);
    expect(previousProject.getState().draft).toEqual(retainedDraft);
    expect(repository.load).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
    wait.resolve();
    expect(await reviewing).toBe("external");
    await reviewBotsProjectMemory(target, memory, {
      reviewProjectMemory,
      projectMemory: previousProject,
    });
    expect(reviewProjectMemory).toHaveBeenLastCalledWith(target, memory);
    expect(previousProject.getState().draft).toEqual(retainedDraft);
  });

  it("does not fall back to a stale static project model when exact-target review fails or is unavailable", async () => {
    const previousProject = openProjectMemory("/approved-old-checkout", {
      load: vi.fn(),
      save: vi.fn(),
    });
    previousProject.configure({ active: true, client: null, conversationId: "old-agent" });
    previousProject.setDraft({ title: "Retained draft", text: "Do not overwrite." });
    const memory = {
      id: "m",
      title: "Selected memory",
      text: "Reviewed content",
      revision: 1,
      enabled: true,
      deleted: false,
      origin,
      updatedAt: 100,
    };
    expect(await reviewBotsProjectMemory(target, memory, { projectMemory: previousProject })).toBe(
      "unavailable",
    );
    const reviewProjectMemory = vi.fn(async () => {
      throw new Error("SONG_KNOWLEDGE_DENIED");
    });
    await expect(
      reviewBotsProjectMemory(target, memory, {
        reviewProjectMemory,
        projectMemory: previousProject,
      }),
    ).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
    expect(previousProject.getState().draft.text).toBe("Do not overwrite.");
  });
});
