import { expect, test, vi } from "vitest";
import { emptyBrief } from "./brief";
import { openProjectMemory } from "./model";
import { setMemoryKnowledgeVisibility } from "./visibility";
import { collectMemoryCaptureSources } from "./capture";
import {
  projectBriefRepository,
  type BriefRepository,
  type BriefSnapshot,
  type ProjectMemoryClient,
} from "./repository";

function fixture() {
  let saved: BriefSnapshot = { brief: emptyBrief(), revision: "r1", modifiedAt: "2026-10-08" };
  const repository: BriefRepository = {
    load: vi.fn(async () => structuredClone(saved)),
    save: vi.fn(async (brief, expected) => {
      if (expected.revision !== saved.revision) throw new Error("PROJECT_BRIEF_CONFLICT");
      saved = {
        brief: structuredClone(brief),
        revision: `${saved.revision}x`,
        modifiedAt: "2026-10-08",
      };
      return structuredClone(saved);
    }),
  };
  const model = openProjectMemory("project", repository);
  model.configure({
    active: true,
    client: null,
    conversationId: "conversation-a",
    provider: "claude",
  });
  return {
    model,
    repository,
    getSaved: () => saved,
    setSaved: (next: BriefSnapshot) => {
      saved = next;
    },
  };
}

test("conversation capture is reviewed, undoable and saves exact edited guidance with original origin", async () => {
  const f = fixture();
  await f.model.load();
  f.model.setDraft({ title: "Unfinished", text: "Keep my exact draft" });
  const source = {
    id: "message-1",
    role: "assistant" as const,
    text: "Use the project gateway.",
    timestamp: "2026-10-23T12:00:00.000Z",
    conversationId: "conversation-a",
    provider: "claude",
  };
  f.model.capture(source);
  expect(f.repository.save).not.toHaveBeenCalled();
  expect(f.model.getState().draft.text).toContain("message message-1");
  f.model.undoCapture();
  expect(f.model.getState().draft).toEqual({
    id: null,
    kind: "decision",
    title: "Unfinished",
    text: "Keep my exact draft",
  });
  f.model.capture(source);
  f.model.setDraft({
    title: "Gateway",
    text: "Only approved gateway operations.\nSource: conversation-a, message-1",
  });
  await f.model.saveDecision();
  expect(f.getSaved().brief.decisions[0]?.text).toBe(
    "Only approved gateway operations.\nSource: conversation-a, message-1",
  );
  expect(f.getSaved().brief.decisions[0]?.origin.conversationId).toBe("conversation-a");
  expect(f.getSaved().brief.decisions[0]).not.toHaveProperty("capture");
});

test("captured proposals retain drafts but cannot save under another conversation or while blocked", async () => {
  const f = fixture();
  await f.model.load();
  const source = {
    id: "message-1",
    role: "user" as const,
    text: "Keep selected work.",
    timestamp: "2026-10-23T12:00:00.000Z",
    conversationId: "conversation-a",
    provider: "claude",
  };
  f.model.capture(source);
  const exact = f.model.getState().draft;
  f.model.configure({
    active: true,
    client: null,
    conversationId: "conversation-b",
    provider: "claude",
  });
  await f.model.saveDecision();
  expect(f.repository.save).not.toHaveBeenCalled();
  expect(f.model.getState().error).toBe("PROJECT_BRIEF_CAPTURE_CHANGED");
  expect(f.model.getState().draft).toEqual(exact);
  f.model.configure({
    active: true,
    client: null,
    conversationId: "conversation-a",
    provider: "claude",
  });
  await f.model.toggleContribution();
  await f.model.saveDecision();
  expect(f.getSaved().brief.decisions).toEqual([]);
  expect(f.model.getState().error).toBe("PROJECT_BRIEF_CONTRIBUTION_DISABLED");
});

test("capture candidates are bounded messages from the selected conversation, never tool output", () => {
  const items = Array.from({ length: 23 }, (_, index) => ({
    kind: "assistant_message" as const,
    id: `m${index}`,
    text: `Decision ${index}`,
    timestamp: new Date("2026-10-23T12:00:00Z"),
  }));
  expect(collectMemoryCaptureSources(items, "a", "codex")).toHaveLength(20);
  expect(collectMemoryCaptureSources(items, "a", "codex")[0]?.id).toBe("m22");
  expect(collectMemoryCaptureSources(items, null, "codex")).toEqual([]);
});

test("capture retains canonical committed IDs separately from display and optimistic IDs", () => {
  const timestamp = new Date("2026-10-24T12:00:00Z");
  const candidates = collectMemoryCaptureSources(
    [
      {
        kind: "user_message",
        id: "client-message",
        messageId: "committed-user",
        text: "Correction",
        timestamp,
      },
      {
        kind: "assistant_message",
        id: "committed-assistant:segment:1",
        messageId: "committed-assistant",
        text: "Decision",
        timestamp,
      },
      { kind: "user_message", id: "optimistic-message", text: "Pending", timestamp },
    ],
    "conversation",
    "codex",
  );
  expect(candidates).toEqual([
    expect.objectContaining({ id: "optimistic-message" }),
    expect.objectContaining({
      id: "committed-assistant:segment:1",
      messageId: "committed-assistant",
    }),
    expect.objectContaining({ id: "client-message", messageId: "committed-user" }),
  ]);
  expect(candidates[0]).not.toHaveProperty("messageId");
});

test("explicit saves retain provenance through edits, reuse with another provider and remove", async () => {
  const f = fixture();
  await f.model.load();
  f.model.setDraft({ title: "Storage", text: "Use the existing gateway." });
  await f.model.saveDecision();
  const decision = f.model.getState().brief.decisions[0]!;
  expect(decision.origin).toEqual({
    conversationId: "conversation-a",
    provider: "claude",
    method: "explicit-save",
  });
  f.model.configure({
    active: true,
    client: null,
    conversationId: "conversation-b",
    provider: "codex",
  });
  f.model.edit(decision.id);
  f.model.setDraft({ text: "Use revision checks." });
  await f.model.saveDecision();
  expect(f.model.getState().brief.decisions[0]!.origin).toEqual(decision.origin);
  f.model.select(decision.id);
  const use = vi.fn(async () => {});
  await f.model.useSelected(use);
  expect(use).toHaveBeenCalledOnce();
  expect(use.mock.calls[0]).toEqual([
    { text: expect.stringContaining("Use revision checks."), files: [] },
  ]);
  expect(use.mock.calls[0]).toEqual([
    {
      text: expect.stringContaining("current instructions and permissions still apply"),
      files: [],
    },
  ]);
  await f.model.remove(decision.id);
  expect(f.model.getState().brief.decisions).toEqual([]);
});

test("recall and per-conversation contribution controls persist and block insertion/saving", async () => {
  const f = fixture();
  await f.model.load();
  await f.model.toggleContribution();
  f.model.setDraft({ title: "Decision", text: "Approved guidance" });
  await f.model.saveDecision();
  expect(f.getSaved().brief.decisions).toEqual([]);
  expect(f.model.getState().error).toBe("PROJECT_BRIEF_CONTRIBUTION_DISABLED");
  await f.model.toggleContribution();
  await f.model.saveDecision();
  const id = f.model.getState().brief.decisions[0]!.id;
  f.model.select(id);
  await f.model.toggleRecall(id);
  expect(f.model.getState().selected).toEqual([]);
  f.model.select(id);
  expect(f.model.getState().selected).toEqual([]);
  await f.model.toggleRecall();
  expect(f.getSaved().brief.recall).toBe(false);
});

test("conflicts retain the exact draft; stale saved decisions are refused at recall", async () => {
  const f = fixture();
  await f.model.load();
  f.model.setDraft({ title: "Scope", text: "Keep project boundaries." });
  await f.model.saveDecision();
  f.model.select(f.model.getState().brief.decisions[0]!.id);
  f.setSaved({ ...f.getSaved(), revision: "external-edit" });
  const use = vi.fn(async () => {});
  await f.model.useSelected(use);
  expect(use).not.toHaveBeenCalled();
  expect(f.model.getState().error).toBe("PROJECT_BRIEF_CHANGED_RELOAD");
  f.model.setDraft({ title: "Unsaved", text: "Keep this draft." });
  await f.model.saveDecision();
  expect(f.model.getState().error).toBe("PROJECT_BRIEF_CONFLICT");
  expect(f.model.getState().draft.text).toBe("Keep this draft.");
});

test("visibility, revocation and reconnect suppress late responses while preserving draft", async () => {
  const f = fixture();
  let resolve!: (value: BriefSnapshot) => void;
  vi.mocked(f.repository.load).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  f.model.setDraft({ title: "Draft", text: "Do not discard." });
  const load = f.model.load();
  f.model.close();
  resolve(f.getSaved());
  await load;
  expect(f.model.getState().brief.decisions).toEqual([]);
  expect(f.model.getState().status).toBe("idle");
  expect(f.model.getState().draft.text).toBe("Do not discard.");
  f.model.configure({ active: true, client: null });
  await f.model.load();
  expect(f.model.getState().status).toBe("ready");
});

test("portable repository uses gateway bounds and exact read revisions, preserving owned metadata", async () => {
  let brief = JSON.stringify(emptyBrief());
  const readFile = vi.fn(async () => ({
    kind: "text",
    size: brief.length,
    bytes: new TextEncoder().encode(brief),
    revision: "read-r1",
    modifiedAt: "date",
  }));
  const writeFile = vi.fn(async (input: { content: string }) => {
    brief = input.content;
    return { status: "written", revision: "write-r2", modifiedAt: "date" };
  });
  const client = {
    listDirectory: vi.fn(async (_cwd: string, path: string) => ({
      entries:
        path === "."
          ? [{ name: ".amble", kind: "directory" }]
          : [{ name: "project-brief.json", kind: "file" }],
    })),
    readFile,
    writeFile,
    createFileEntry: vi.fn(),
  } as unknown as ProjectMemoryClient;
  const repository = projectBriefRepository(client, "approved-project");
  const base = await repository.load();
  await repository.save({ ...base.brief, recall: false }, base);
  expect(readFile).toHaveBeenCalledWith(
    "approved-project",
    ".amble/project-brief.json",
    undefined,
    128 * 1024,
  );
  expect(writeFile).toHaveBeenCalledWith(
    expect.objectContaining({ expectedRevision: "read-r1", expectedModifiedAt: "date" }),
  );
  brief = '{"owner":"some-other-tool"}';
  await expect(repository.load()).rejects.toThrow();
});

test("missing metadata is distinct from denied reads; creation never overwrites a concurrent brief", async () => {
  const client = {
    listDirectory: vi.fn(async () => ({ entries: [] })),
    readFile: vi.fn(),
    writeFile: vi.fn(),
    createFileEntry: vi.fn(async (input: { kind: string }) => ({
      success: input.kind === "directory",
    })),
  } as unknown as ProjectMemoryClient;
  const repository = projectBriefRepository(client, "project");
  const base = await repository.load();
  expect(base.revision).toBeNull();
  expect(client.readFile).not.toHaveBeenCalled();
  await expect(repository.save(emptyBrief(), base)).rejects.toThrow("PROJECT_BRIEF_CONFLICT");
  expect(client.writeFile).not.toHaveBeenCalled();
  vi.mocked(client.listDirectory).mockRejectedValueOnce(new Error("permission denied"));
  await expect(repository.load()).rejects.toThrow("permission denied");
});

test("section visibility retains trusted brief, selections and drafts, but cancels hidden operations", async () => {
  const f = fixture();
  const knowledge = { setVisible: vi.fn() };
  await f.model.load();
  f.model.setDraft({ title: "Saved", text: "Approved decision" });
  await f.model.saveDecision();
  const id = f.model.getState().brief.decisions[0]!.id;
  f.model.select(id);
  f.model.setDraft({ title: "Unfinished", text: "Keep editor" });
  const saves = vi.mocked(f.repository.save).mock.calls.length;
  const onUse = vi.fn(async () => {});
  setMemoryKnowledgeVisibility(f.model, knowledge, true, "references");
  await f.model.saveDecision();
  await f.model.load();
  await f.model.useSelected(onUse);
  expect(f.repository.save).toHaveBeenCalledTimes(saves);
  expect(onUse).not.toHaveBeenCalled();
  expect(f.model.getState().selected).toEqual([id]);
  expect(f.model.getState().draft.text).toBe("Keep editor");
  setMemoryKnowledgeVisibility(f.model, knowledge, true, "knowledge");
  await f.model.setDocuments(["docs/requirements.md"]);
  expect(f.model.getState().brief.documents).toEqual(["docs/requirements.md"]);
  await f.model.useSelected(onUse);
  expect(onUse).not.toHaveBeenCalled();
  setMemoryKnowledgeVisibility(f.model, knowledge, true, "memory");
  let resolve!: (value: BriefSnapshot) => void;
  vi.mocked(f.repository.load).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = f.model.load();
  setMemoryKnowledgeVisibility(f.model, knowledge, true, "compatibility");
  resolve({ ...f.getSaved(), revision: "late-read", brief: { ...emptyBrief(), recall: false } });
  await pending;
  setMemoryKnowledgeVisibility(f.model, knowledge, true, "memory");
  expect(f.model.getState().revision).not.toBe("late-read");
  expect(f.model.getState().selected).toEqual([id]);
  expect(f.model.getState().draft.text).toBe("Keep editor");
  expect(f.model.getState().status).toBe("ready");
});
