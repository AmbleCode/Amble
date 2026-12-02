import { expect, test, vi } from "vitest";
import {
  ProjectLessonsService,
  type LessonEvidence,
  type LessonMemorySnapshot,
  type ProjectLessonsPorts,
} from "./index.js";
const ref: LessonEvidence = {
  id: "message-1",
  projectId: "p",
  conversationId: "chat",
  provider: "provider",
  messageId: "message-1",
  revision: "r1",
  sourceRevision: "source1",
  resultRevision: null,
  kind: "user-correction",
};
function fixture() {
  let state: unknown = null;
  let memory: LessonMemorySnapshot = { revision: "m1", enabled: true, decisions: [] };
  let allowed = true;
  let evidence: LessonEvidence | null = ref;
  let serial = 0;
  const ports: ProjectLessonsPorts = {
    load: vi.fn(async () => state),
    save: vi.fn(async (_project, next) => {
      state = structuredClone(next);
    }),
    readEvidence: vi.fn(async () => evidence),
    readMemory: vi.fn(async () => structuredClone(memory)),
    saveDecision: vi.fn(async (_access, input, expected) => {
      expect(expected).toBe(memory.revision);
      const decision = {
        id: input.id,
        title: input.title,
        text: input.text,
        revision: `d${++serial}`,
        recall: true,
      };
      memory = {
        ...memory,
        revision: `m${serial + 1}`,
        decisions: [
          ...memory.decisions
            .filter((row) => row.id !== input.id)
            .map((row) =>
              input.disableDecisionIds.includes(row.id)
                ? Object.assign({}, row, { recall: false })
                : row,
            ),
          decision,
        ],
      };
      return decision;
    }),
    disableDecisions: vi.fn(async (_access, ids) => {
      memory = {
        ...memory,
        revision: "withdrawn",
        decisions: memory.decisions.map((row) =>
          ids.includes(row.id) ? Object.assign({}, row, { recall: false }) : row,
        ),
      };
    }),
    newId: () => `proposal-${++serial}`,
    now: () => 0,
  };
  const service = new ProjectLessonsService(ports);
  const access = { projectId: "p", actor: "owner" as const, authorize: async () => allowed };
  return {
    ports,
    access,
    service,
    deny: () => {
      allowed = false;
    },
    evidence: (next: LessonEvidence | null) => {
      evidence = next;
    },
    memory: (next: LessonMemorySnapshot) => {
      memory = next;
    },
  };
}
const propose = {
  action: "propose",
  title: "Use affected tests",
  text: "Run the affected check before review.",
  applicability: "After changing this feature",
  evidence: [ref],
};
test("only owner-selected eligible current-project evidence can propose, with no automatic save", async () => {
  const f = fixture();
  await expect(f.service.execute({ ...f.access, actor: "agent" }, propose)).rejects.toThrow(
    "PROJECT_LESSONS_DENIED",
  );
  await expect(
    f.service.execute(f.access, { ...propose, evidence: [{ ...ref, projectId: "other" }] }),
  ).rejects.toThrow("PROJECT_LESSONS_EVIDENCE_CHANGED");
  const result = await f.service.execute(f.access, propose);
  expect(result.type).toBe("proposed");
  expect(f.ports.saveDecision).not.toHaveBeenCalled();
});
test("review saves via Memory; withdrawal blocks both lesson and normal decision recall", async () => {
  const f = fixture();
  const proposed = await f.service.execute(f.access, propose);
  if (proposed.type !== "proposed") throw Error("expected proposal");
  const reviewed = await f.service.execute(f.access, {
    action: "review",
    id: proposed.lesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [],
  });
  expect(f.ports.saveDecision).toHaveBeenCalledOnce();
  const recall = await f.service.execute(f.access, { action: "recall", ids: [proposed.lesson.id] });
  expect(recall.type).toBe("recall");
  if (recall.type === "recall") expect(recall.text).toContain("message-1@r1");
  await f.service.execute(f.access, {
    action: "withdraw",
    id: proposed.lesson.id,
    expectedRevision: 2,
  });
  expect(f.ports.disableDecisions).toHaveBeenCalledOnce();
  await expect(
    f.service.execute(f.access, { action: "recall", ids: [proposed.lesson.id] }),
  ).rejects.toThrow("PROJECT_LESSONS_EVIDENCE_CHANGED");
  expect(reviewed.type).toBe("reviewed");
});

test("unchanged proposal, review and withdrawal responses pass the outgoing strict-record gate", async () => {
  const f = fixture();
  const proposed = await f.service.execute(f.access, propose);
  if (proposed.type !== "proposed") throw Error("expected proposal");
  await f.service.assertResponseCurrent(f.access, proposed);
  const reviewed = await f.service.execute(f.access, {
    action: "review",
    id: proposed.lesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [],
  });
  await f.service.assertResponseCurrent(f.access, reviewed);
  await expect(f.service.assertResponseCurrent(f.access, proposed)).rejects.toThrow(
    "PROJECT_LESSONS_EVIDENCE_CHANGED",
  );
  const withdrawn = await f.service.execute(f.access, {
    action: "withdraw",
    id: proposed.lesson.id,
    expectedRevision: 2,
  });
  await f.service.assertResponseCurrent(f.access, withdrawn);
  await expect(f.service.assertResponseCurrent(f.access, reviewed)).rejects.toThrow(
    "PROJECT_LESSONS_EVIDENCE_CHANGED",
  );
});
test("changed evidence and permission invalidate pending proposals before Memory writes", async () => {
  const f = fixture();
  const proposed = await f.service.execute(f.access, propose);
  if (proposed.type !== "proposed") throw Error("expected proposal");
  f.evidence({ ...ref, revision: "changed" });
  await expect(
    f.service.execute(f.access, {
      action: "review",
      id: proposed.lesson.id,
      expectedRevision: 1,
      outcome: "accept",
      acknowledgedConflicts: [],
    }),
  ).rejects.toThrow("PROJECT_LESSONS_EVIDENCE_CHANGED");
  expect(f.ports.saveDecision).not.toHaveBeenCalled();
  f.deny();
  await expect(f.service.execute(f.access, { action: "list" })).rejects.toThrow(
    "PROJECT_LESSONS_DENIED",
  );
});
test("conflicts need explicit current review and supersession preserves provenance", async () => {
  const f = fixture();
  const first = await f.service.execute(f.access, propose);
  if (first.type !== "proposed") throw Error("expected proposal");
  await f.service.execute(f.access, {
    action: "review",
    id: first.lesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [],
  });
  const second = await f.service.execute(f.access, { ...propose, text: "Use a corrected check." });
  if (second.type !== "proposed") throw Error("expected proposal");
  await expect(
    f.service.execute(f.access, {
      action: "review",
      id: second.lesson.id,
      expectedRevision: 1,
      outcome: "accept",
      acknowledgedConflicts: [],
    }),
  ).rejects.toThrow("PROJECT_LESSONS_CONFLICT_REVIEW_REQUIRED");
  const result = await f.service.execute(f.access, {
    action: "review",
    id: second.lesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [`lesson-${first.lesson.id}`],
    supersedes: first.lesson.id,
  });
  expect(result.type === "reviewed" && result.lesson.supersedes).toBe(first.lesson.id);
  const listed = await f.service.execute(f.access, { action: "list" });
  expect(
    listed.type === "lessons" && listed.lessons.find((row) => row.id === first.lesson.id)?.status,
  ).toBe("superseded");
});
test("revocation during evidence resolution prevents outgoing proposal metadata", async () => {
  const f = fixture();
  vi.mocked(f.ports.readEvidence).mockImplementation(async () => {
    f.deny();
    return ref;
  });
  await expect(f.service.execute(f.access, propose)).rejects.toThrow("PROJECT_LESSONS_DENIED");
  expect(f.ports.save).not.toHaveBeenCalled();
});

test("queued recall/list responses are invalid after withdrawal, evidence edits or Memory edits", async () => {
  for (const change of ["withdraw", "evidence", "memory"] as const) {
    const f = fixture();
    const proposed = await f.service.execute(f.access, propose);
    if (proposed.type !== "proposed") throw Error("expected proposal");
    await f.service.execute(f.access, {
      action: "review",
      id: proposed.lesson.id,
      expectedRevision: 1,
      outcome: "accept",
      acknowledgedConflicts: [],
    });
    const recall = await f.service.execute(f.access, {
      action: "recall",
      ids: [proposed.lesson.id],
    });
    const listed = await f.service.execute(f.access, { action: "list" });
    await f.service.assertResponseCurrent(f.access, recall);
    await f.service.assertResponseCurrent(f.access, listed);
    if (change === "withdraw")
      await f.service.execute(f.access, {
        action: "withdraw",
        id: proposed.lesson.id,
        expectedRevision: 2,
      });
    if (change === "evidence") f.evidence({ ...ref, revision: "changed" });
    if (change === "memory") f.memory({ revision: "edited", enabled: true, decisions: [] });
    await expect(f.service.assertResponseCurrent(f.access, recall)).rejects.toThrow(
      "PROJECT_LESSONS_",
    );
    await expect(f.service.assertResponseCurrent(f.access, listed)).rejects.toThrow(
      "PROJECT_LESSONS_",
    );
  }
});
