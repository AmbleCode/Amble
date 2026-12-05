import { expect, test, vi } from "vitest";
import { createLessonMemoryAdapter } from "./memory";
import type {
  BriefSnapshot,
  BriefRepository,
} from "@/features/knowledge-and-memory/project-memory/persistence";
const empty = (): BriefSnapshot => ({
  brief: {
    owner: "amble-project-brief",
    version: 1,
    recall: true,
    decisions: [],
    documents: [],
    blockedConversations: [],
  },
  revision: "r1",
  modifiedAt: "2026-10-24T00:00:00.000Z",
  scope: "worktree",
});
const input = {
  id: "lesson-one",
  title: "A lesson",
  text: "Reviewed text",
  evidence: [
    {
      id: "m",
      projectId: "p",
      conversationId: "chat",
      provider: "provider",
      messageId: "m",
      revision: "v1",
      sourceRevision: null,
      resultRevision: null,
      kind: "user-correction" as const,
    },
  ],
  disableDecisionIds: [],
};
test("Memory adapter preserves origin, reuses exact decisions, and disables normal recall", async () => {
  let snapshot = empty();
  const save = vi.fn<BriefRepository["save"]>(async (brief, expected) => {
    expect(expected.revision).toBe(snapshot.revision);
    snapshot = { ...snapshot, brief, revision: snapshot.revision + "+" };
    return snapshot;
  });
  const adapter = createLessonMemoryAdapter(
    { load: async () => snapshot, save },
    () => "2026-10-24T00:00:00.000Z",
  );
  const before = await adapter.readMemory();
  await adapter.saveDecision(input, before.revision);
  expect(snapshot.brief.decisions[0].origin).toEqual({
    conversationId: "chat",
    provider: "provider",
    method: "explicit-save",
  });
  const next = await adapter.readMemory();
  expect((await adapter.readMemory()).revision).toBe(next.revision);
  await adapter.saveDecision(input, next.revision);
  expect(snapshot.brief.decisions).toHaveLength(1);
  await adapter.disableDecisions([input.id], (await adapter.readMemory()).revision);
  expect(snapshot.brief.decisions[0].recall).toBe(false);
});
test("scope changes and blocked conversations cannot save reviewed lessons", async () => {
  let snapshot = empty();
  const save = vi.fn<BriefRepository["save"]>();
  const adapter = createLessonMemoryAdapter({ load: async () => snapshot, save });
  const base = await adapter.readMemory();
  snapshot = { ...snapshot, scope: "off" };
  await expect(adapter.saveDecision(input, base.revision)).rejects.toThrow(
    "PROJECT_LESSONS_DECISION_CHANGED",
  );
  snapshot = { ...empty(), brief: { ...empty().brief, blockedConversations: ["chat"] } };
  await expect(adapter.saveDecision(input, (await adapter.readMemory()).revision)).rejects.toThrow(
    "PROJECT_LESSONS_DENIED",
  );
  expect(save).not.toHaveBeenCalled();
});
