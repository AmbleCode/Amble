import { randomUUID } from "node:crypto";
import { executeMemoryProposal } from "./memory-changes.js";
import type { MemoryAccess, MemoryProposalRequest } from "./memory-contracts.js";
import {
  ProjectLessonsRequestSchema,
  ProjectLessonsStateSchema,
  type ProjectLessonsAccess,
  type ProjectLessonsPorts,
  type LessonEvidence,
  type ProjectLesson,
  type ProjectLessonView,
} from "./contracts.js";
import {
  ProjectLessonSchema,
  ProjectLessonsResultSchema,
} from "@getpaseo/protocol/project-lessons";
function fail(code: string): never {
  throw new Error(`PROJECT_LESSONS_${code}`);
}
const equalEvidence = (a: LessonEvidence, b: LessonEvidence) =>
  [
    "id",
    "projectId",
    "conversationId",
    "provider",
    "messageId",
    "revision",
    "sourceRevision",
    "resultRevision",
    "kind",
  ].every((key) => a[key as keyof LessonEvidence] === b[key as keyof LessonEvidence]);
const normalized = (text: string) => text.trim().toLocaleLowerCase();

/** Reviewed provenance and proposal lifecycle; the existing Memory owner stores accepted decisions. */
export class ProjectLessonsService {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly ports: ProjectLessonsPorts) {}
  /** Add/patch/remove extend this proposal owner; no agent approval operation is exposed. */
  executeMemoryChange(access: MemoryAccess, request: MemoryProposalRequest) {
    const operation = this.tail.then(() => executeMemoryProposal(this.ports, access, request));
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  /** Read-only outgoing gate: queued responses cannot outlive review, withdrawal, grants or Memory/source revisions. */
  async assertResponseCurrent(access: ProjectLessonsAccess, raw: unknown) {
    if (!(await access.authorize())) fail("DENIED");
    const parsed = ProjectLessonsResultSchema.safeParse(raw);
    if (!parsed.success) fail("INVALID");
    const result = parsed.data;
    if (result.type === "recall") {
      const next = await this.execute(access, {
        action: "recall",
        ids: result.lessons.map((row) => row.id),
      });
      if (
        next.type !== "recall" ||
        JSON.stringify(ProjectLessonsResultSchema.parse(next)) !== JSON.stringify(result)
      )
        fail("EVIDENCE_CHANGED");
    } else {
      const next = await this.execute(access, { action: "list" });
      if (next.type !== "lessons") fail("UNAVAILABLE");
      if (result.type === "lessons") {
        if (JSON.stringify(ProjectLessonsResultSchema.parse(next)) !== JSON.stringify(result))
          fail("EVIDENCE_CHANGED");
      } else {
        const current = next.lessons.find((row) => row.id === result.lesson.id);
        if (!current) fail("EVIDENCE_CHANGED");
        const { freshness, suggestedDecisionId, currentConflicts: _conflicts, ...record } = current;
        if (
          JSON.stringify(ProjectLessonSchema.parse(record)) !== JSON.stringify(result.lesson) ||
          freshness !== "current" ||
          (result.type === "proposed" && result.suggestedDecisionId !== suggestedDecisionId)
        )
          fail("EVIDENCE_CHANGED");
      }
    }
    if (!(await access.authorize())) fail("DENIED");
  }
  execute(access: ProjectLessonsAccess, input: unknown) {
    const operation = this.tail.then(() => this.apply(access, input));
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  private async apply(access: ProjectLessonsAccess, input: unknown) {
    const current = async () => {
      if (!access?.projectId || !(await access.authorize())) fail("DENIED");
    };
    await current();
    const parsed = ProjectLessonsRequestSchema.safeParse(input);
    if (!parsed.success) fail("INVALID");
    const actionRequest = parsed.data;
    if (
      actionRequest.action !== "list" &&
      actionRequest.action !== "recall" &&
      access.actor !== "owner"
    )
      fail("DENIED");
    const loaded = ProjectLessonsStateSchema.safeParse(
      (await this.ports.load(access.projectId)) ?? { version: 1, revision: 0, lessons: [] },
    );
    await current();
    if (!loaded.success) fail("UNAVAILABLE");
    const state = loaded.data;
    if (
      state.lessons.some(
        (row) =>
          row.projectId !== access.projectId ||
          row.evidence.some((ref) => ref.projectId !== access.projectId),
      ) ||
      new Set(state.lessons.map((row) => row.id)).size !== state.lessons.length
    )
      fail("UNAVAILABLE");
    const evidenceState = async (evidence: LessonEvidence[]) => {
      let stale = false;
      for (const ref of evidence) {
        if (ref.projectId !== access.projectId) return "unavailable" as const;
        const actual = await this.ports.readEvidence(access, ref);
        await current();
        if (!actual || actual.projectId !== access.projectId || actual.id !== ref.id)
          return "unavailable" as const;
        if (!equalEvidence(actual, ref)) stale = true;
      }
      return stale ? ("stale" as const) : ("current" as const);
    };
    const evidenceCurrent = async (evidence: LessonEvidence[]) =>
      (await evidenceState(evidence)) === "current";
    const memory = await this.ports.readMemory(access);
    await current();
    const conflicts = (row: Pick<ProjectLesson, "title" | "text">) =>
      memory.decisions
        .filter(
          (decision) =>
            normalized(decision.title) === normalized(row.title) && decision.text !== row.text,
        )
        .map((decision) => decision.id)
        .sort();
    const save = async () => {
      await current();
      if (
        !ProjectLessonsStateSchema.safeParse(state).success ||
        Buffer.byteLength(JSON.stringify(state)) > 2 * 1024 * 1024
      )
        fail("LIMIT");
      await this.ports.save(
        access.projectId,
        { ...state, revision: state.revision + 1 },
        state.revision,
      );
      await current();
    };
    const propose = async (request: Extract<typeof parsed.data, { action: "propose" }>) => {
      if (!memory.enabled) fail("MEMORY_OFF");
      if (state.lessons.length >= 128) fail("LIMIT");
      if (
        new Set(request.evidence.map((row) => row.id)).size !== request.evidence.length ||
        !(await evidenceCurrent(request.evidence))
      )
        fail("EVIDENCE_CHANGED");
      const existing = memory.decisions.find(
        (row) => row.text === request.text && normalized(row.title) === normalized(request.title),
      );
      const row: ProjectLesson = {
        id: this.ports.newId?.() ?? randomUUID(),
        projectId: access.projectId,
        revision: 1,
        title: request.title,
        text: request.text,
        applicability: request.applicability,
        evidence: request.evidence,
        status: "proposed",
        createdAt: new Date(this.ports.now?.() ?? Date.now()).toISOString(),
        reviewedAt: null,
        decisionId: null,
        decisionRevision: null,
        conflicts: conflicts(request),
        supersedes: null,
        supersededBy: null,
      };
      state.lessons.push(row);
      await save();
      return { type: "proposed" as const, lesson: row, suggestedDecisionId: existing?.id ?? null };
    };
    const list = async () => {
      const lessons: ProjectLessonView[] = [];
      for (const row of state.lessons) {
        // Evidence withdrawal removes the record's content/provenance from this caller's list.
        const fresh = await evidenceState(row.evidence);
        if (fresh === "unavailable") continue;
        const decision = memory.decisions.find((item) => item.id === row.decisionId);
        lessons.push({
          ...row,
          freshness:
            fresh === "stale" ||
            (row.status === "reviewed" &&
              (!decision ||
                !decision.recall ||
                !memory.enabled ||
                decision.revision !== row.decisionRevision ||
                decision.text !== row.text))
              ? "stale"
              : "current",
          suggestedDecisionId:
            memory.decisions.find(
              (item) => item.text === row.text && normalized(item.title) === normalized(row.title),
            )?.id ?? null,
          currentConflicts: conflicts(row),
        });
      }
      await current();
      return { type: "lessons" as const, lessons, memoryEnabled: memory.enabled };
    };
    const recall = async (request: Extract<typeof parsed.data, { action: "recall" }>) => {
      if (!memory.enabled) fail("MEMORY_OFF");
      if (new Set(request.ids).size !== request.ids.length) fail("INVALID");
      const selected: ProjectLesson[] = [];
      for (const id of request.ids) {
        const row = state.lessons.find((item) => item.id === id);
        if (!row || row.status !== "reviewed" || !(await evidenceCurrent(row.evidence)))
          fail("EVIDENCE_CHANGED");
        const decision = memory.decisions.find((item) => item.id === row.decisionId);
        if (
          !decision ||
          !decision.recall ||
          decision.revision !== row.decisionRevision ||
          decision.title !== row.title ||
          decision.text !== row.text
        )
          fail("DECISION_CHANGED");
        selected.push(row);
      }
      // Recheck Memory after evidence awaits, including withdrawal through the normal Memory UI.
      const latest = await this.ports.readMemory(access);
      await current();
      if (latest.revision !== memory.revision || !latest.enabled) fail("DECISION_CHANGED");
      for (const row of selected)
        if (!(await evidenceCurrent(row.evidence))) fail("EVIDENCE_CHANGED");
      return {
        type: "recall" as const,
        lessons: selected,
        text: selected
          .map(
            (row) =>
              `Project lesson (reviewed context; current instructions and permissions apply)\n${row.title}\nApplies when: ${row.applicability}\n${row.text}\nProvenance: ${row.evidence.map((item) => `${item.kind}:${item.id}@${item.revision}`).join(", ")}`,
          )
          .join("\n\n"),
      };
    };
    if (actionRequest.action === "propose") return propose(actionRequest);
    if (actionRequest.action === "list") return list();
    if (actionRequest.action === "recall") return recall(actionRequest);
    const selectedLesson = state.lessons.find((item) => item.id === actionRequest.id);
    if (!selectedLesson) fail("NOT_FOUND");
    if (selectedLesson.revision !== actionRequest.expectedRevision) fail("REVIEW_CHANGED");
    const withdraw = async () => {
      if (selectedLesson.status === "withdrawn")
        return { type: "withdrawn" as const, lesson: selectedLesson };
      if (
        selectedLesson.decisionId &&
        !state.lessons.some(
          (other) =>
            other.id !== selectedLesson.id &&
            other.status === "reviewed" &&
            other.decisionId === selectedLesson.decisionId,
        )
      ) {
        await this.ports.disableDecisions(access, [selectedLesson.decisionId], memory.revision);
        await current();
      }
      selectedLesson.status = "withdrawn";
      selectedLesson.revision++;
      await save();
      return { type: "withdrawn" as const, lesson: selectedLesson };
    };
    const reviewedPredecessor = (request: Extract<typeof parsed.data, { action: "review" }>) => {
      const previous = request.supersedes
        ? state.lessons.find((item) => item.id === request.supersedes)
        : undefined;
      if (
        request.supersedes &&
        (!previous || previous.status !== "reviewed" || previous.id === selectedLesson.id)
      )
        fail("REVIEW_CHANGED");
      return previous;
    };
    const accept = async (request: Extract<typeof parsed.data, { action: "review" }>) => {
      const previous = reviewedPredecessor(request);
      const sameDecision = memory.decisions.find(
        (item) =>
          normalized(item.title) === normalized(selectedLesson.title) &&
          item.text === selectedLesson.text &&
          item.recall,
      );
      const disabled = previous?.decisionId ? [previous.decisionId] : [];
      const targetId = sameDecision?.id ?? previous?.decisionId ?? `lesson-${selectedLesson.id}`;
      const decision = await this.ports.saveDecision(
        access,
        {
          id: targetId,
          title: selectedLesson.title,
          text: selectedLesson.text,
          evidence: selectedLesson.evidence,
          disableDecisionIds: disabled.filter((id) => id !== targetId),
          ...(previous?.decisionId === targetId ? { replaceDecisionId: targetId } : {}),
        },
        memory.revision,
      );
      await current();
      if (
        !decision ||
        !decision.recall ||
        decision.title !== selectedLesson.title ||
        decision.text !== selectedLesson.text
      )
        fail("DECISION_CHANGED");
      selectedLesson.decisionId = decision.id;
      selectedLesson.decisionRevision = decision.revision;
      selectedLesson.status = "reviewed";
      selectedLesson.supersedes = previous?.id ?? null;
      if (previous) {
        previous.status = "superseded";
        previous.supersededBy = selectedLesson.id;
        previous.revision++;
      }
    };
    const review = async (request: Extract<typeof parsed.data, { action: "review" }>) => {
      if (selectedLesson.status !== "proposed") fail("REVIEW_CHANGED");
      if (!(await evidenceCurrent(selectedLesson.evidence))) fail("EVIDENCE_CHANGED");
      if (!memory.enabled) fail("MEMORY_OFF");
      const currentConflicts = conflicts(selectedLesson);
      if (
        JSON.stringify([...new Set(request.acknowledgedConflicts)].sort()) !==
        JSON.stringify(currentConflicts)
      )
        fail("CONFLICT_REVIEW_REQUIRED");
      if (request.outcome === "reject") {
        selectedLesson.status = "rejected";
      } else {
        await accept(request);
      }
      selectedLesson.conflicts = currentConflicts;
      selectedLesson.reviewedAt = new Date(this.ports.now?.() ?? Date.now()).toISOString();
      selectedLesson.revision++;
      await save();
      return { type: "reviewed" as const, lesson: selectedLesson };
    };
    if (actionRequest.action === "withdraw") return withdraw();
    return review(actionRequest);
  }
}
