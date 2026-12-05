import type {
  BriefRepository,
  BriefSnapshot,
} from "@/features/knowledge-and-memory/project-memory/persistence/index";
import type { LessonEvidence } from "./contracts";

const fingerprint = (snapshot: BriefSnapshot) =>
  JSON.stringify([
    snapshot.revision,
    snapshot.scopeRevision ?? null,
    snapshot.repositoryRevision ?? null,
    snapshot.scope ?? "worktree",
    snapshot.repositoryRoot ?? null,
  ]);
/** Existing scoped Memory persistence; no fallback storage or implicit repository scope. */
export function createLessonMemoryAdapter(
  repository: BriefRepository,
  now = () => new Date().toISOString(),
) {
  const snapshots = new Map<string, BriefSnapshot>();
  let serial = 0;
  let latestFingerprint = "";
  let latestRevision = "";
  const readMemory = async () => {
    const snapshot = await repository.load();
    const currentFingerprint = fingerprint(snapshot);
    const revision =
      currentFingerprint === latestFingerprint ? latestRevision : `memory-${++serial}`;
    latestFingerprint = currentFingerprint;
    latestRevision = revision;
    snapshots.clear();
    snapshots.set(revision, snapshot);
    return {
      revision,
      enabled: snapshot.brief.recall && snapshot.scope !== "off" && !snapshot.repositoryError,
      decisions: snapshot.brief.decisions.map((row) => ({
        id: row.id,
        title: row.title,
        text: row.text,
        revision: row.updatedAt,
        recall: row.recall,
      })),
    };
  };
  const expected = async (revision: string) => {
    const base = snapshots.get(revision);
    if (!base) throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
    const current = await repository.load();
    if (fingerprint(base) !== fingerprint(current))
      throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
    if (!current.brief.recall || current.scope === "off" || current.repositoryError)
      throw new Error("PROJECT_LESSONS_MEMORY_OFF");
    return current;
  };
  return {
    readMemory,
    async saveDecision(
      input: {
        id: string;
        title: string;
        text: string;
        evidence: LessonEvidence[];
        disableDecisionIds: string[];
        replaceDecisionId?: string;
      },
      expectedMemoryRevision: string,
    ) {
      const base = await expected(expectedMemoryRevision);
      if (
        input.evidence.some(
          (row) =>
            row.conversationId && base.brief.blockedConversations.includes(row.conversationId),
        )
      )
        throw new Error("PROJECT_LESSONS_DENIED");
      const existing = base.brief.decisions.find((row) => row.id === input.id);
      if (
        existing &&
        (existing.title !== input.title || existing.text !== input.text) &&
        input.replaceDecisionId !== existing.id
      )
        throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
      const time = now();
      const decision = existing
        ? {
            ...existing,
            title: input.title,
            text: input.text,
            recall: true,
            updatedAt: input.replaceDecisionId ? time : existing.updatedAt,
          }
        : {
            id: input.id,
            kind: "decision" as const,
            title: input.title,
            text: input.text,
            recall: true,
            createdAt: time,
            updatedAt: time,
            origin: {
              method: "explicit-save" as const,
              conversationId: input.evidence[0]?.conversationId ?? null,
              provider: input.evidence[0]?.provider ?? null,
            },
          };
      const decisions = base.brief.decisions
        .filter((row) => row.id !== input.id)
        .map((row) =>
          input.disableDecisionIds.includes(row.id)
            ? Object.assign({}, row, { recall: false, updatedAt: time })
            : row,
        );
      const saved = await repository.save(
        { ...base.brief, decisions: [...decisions, decision] },
        base,
      );
      snapshots.clear();
      const row = saved.brief.decisions.find(
        (item) => item.id === input.id || (item.title === input.title && item.text === input.text),
      );
      if (!row) throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
      return {
        id: row.id,
        title: row.title,
        text: row.text,
        revision: row.updatedAt,
        recall: row.recall,
      };
    },
    async disableDecisions(ids: string[], expectedMemoryRevision: string) {
      const base = await expected(expectedMemoryRevision);
      await repository.save(
        {
          ...base.brief,
          decisions: base.brief.decisions.map((row) =>
            ids.includes(row.id) ? { ...row, recall: false, updatedAt: now() } : row,
          ),
        },
        base,
      );
      snapshots.clear();
    },
  };
}
