import type {
  LessonEvidence,
  ProjectLessonView,
  ProjectLessonsPort,
  ProjectLessonsRequest,
  ProjectLessonsResult,
} from "./contracts";

export function openProjectLessons(scopeKey: string, projectId: string) {
  let state = {
    active: false,
    available: false,
    busy: false,
    loaded: false,
    memoryEnabled: false,
    lessons: [] as ProjectLessonView[],
    title: "",
    text: "",
    applicability: "",
    evidence: [] as LessonEvidence[],
    selected: [] as string[],
    error: null as string | null,
    draftVersion: 0,
  };
  let port: ProjectLessonsPort | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const run = async (
    input: ProjectLessonsRequest,
    apply: (result: ProjectLessonsResult) => void,
  ) => {
    if (!state.active || !port || state.busy) return;
    const owned = ++generation;
    const ownedPort = port;
    publish({ busy: true, error: null });
    try {
      const result = await ownedPort.execute(input);
      if (owned === generation && state.active && port === ownedPort) apply(result);
    } catch (error) {
      if (owned === generation && state.active)
        publish({
          error:
            error instanceof Error && /^PROJECT_LESSONS_[A-Z_]+$/.test(error.message)
              ? error.message
              : "PROJECT_LESSONS_UNAVAILABLE",
        });
    } finally {
      if (owned === generation) publish({ busy: false });
    }
  };
  return {
    scopeKey,
    projectId,
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    configure(next: { scopeKey: string; port: ProjectLessonsPort | null; active: boolean }) {
      if (next.scopeKey !== scopeKey) throw new Error("PROJECT_LESSONS_SCOPE_CHANGED");
      if (next.port === port && next.active === state.active) return;
      generation++;
      const changed = next.port !== port;
      port = next.port;
      publish({
        active: next.active,
        available: !!port,
        busy: false,
        loaded: false,
        lessons: changed || !next.active ? [] : state.lessons,
      });
    },
    edit(patch: Partial<Pick<typeof state, "title" | "text" | "applicability">>) {
      publish(patch);
    },
    selectEvidence(evidence: LessonEvidence) {
      if (evidence.projectId !== projectId) {
        publish({ error: "PROJECT_LESSONS_SCOPE_CHANGED" });
        return;
      }
      const exists = state.evidence.some((row) => row.id === evidence.id);
      if (!exists && state.evidence.length >= 8) return;
      publish({
        evidence: exists
          ? state.evidence.filter((row) => row.id !== evidence.id)
          : [...state.evidence, evidence],
      });
    },
    select(id: string) {
      publish({
        selected: state.selected.includes(id)
          ? state.selected.filter((item) => item !== id)
          : [...state.selected, id].slice(0, 8),
      });
    },
    load: () =>
      run({ action: "list" }, (result) => {
        if (result.type === "lessons")
          publish({ lessons: result.lessons, memoryEnabled: result.memoryEnabled, loaded: true });
      }),
    propose: () =>
      run(
        {
          action: "propose",
          title: state.title,
          text: state.text,
          applicability: state.applicability,
          evidence: state.evidence,
        },
        (result) => {
          if (result.type === "proposed")
            publish({
              lessons: [
                ...state.lessons,
                {
                  ...result.lesson,
                  freshness: "current",
                  currentConflicts: result.lesson.conflicts,
                  suggestedDecisionId: result.suggestedDecisionId,
                },
              ],
              title: "",
              text: "",
              applicability: "",
              evidence: [],
              draftVersion: state.draftVersion + 1,
            });
        },
      ),
    review: (
      lesson: ProjectLessonView,
      outcome: "accept" | "reject",
      acknowledgedConflicts: string[],
      supersedes?: string,
    ) =>
      run(
        {
          action: "review",
          id: lesson.id,
          expectedRevision: lesson.revision,
          outcome,
          acknowledgedConflicts,
          ...(supersedes ? { supersedes } : {}),
        },
        (result) => {
          if (result.type === "reviewed")
            publish({
              lessons: state.lessons.map((row) => {
                if (row.id === result.lesson.id) return { ...row, ...result.lesson };
                if (row.id === supersedes)
                  return { ...row, status: "superseded", supersededBy: result.lesson.id };
                return row;
              }),
            });
        },
      ),
    withdraw: (lesson: ProjectLessonView) =>
      run({ action: "withdraw", id: lesson.id, expectedRevision: lesson.revision }, (result) => {
        if (result.type === "withdrawn")
          publish({
            lessons: state.lessons.map((row) =>
              row.id === result.lesson.id ? { ...row, ...result.lesson } : row,
            ),
            selected: state.selected.filter((id) => id !== lesson.id),
          });
      }),
    recall(onUse: (text: string) => void) {
      return run({ action: "recall", ids: state.selected }, (result) => {
        if (result.type === "recall") onUse(result.text);
      });
    },
  };
}
export type ProjectLessonsModel = ReturnType<typeof openProjectLessons>;
