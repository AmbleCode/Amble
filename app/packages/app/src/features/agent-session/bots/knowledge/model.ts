import {
  SongKnowledgeResultSchema,
  type SongKnowledgeRequest,
  type SongKnowledgeResult,
  type SongKnowledgeSnapshot,
  type SongResearchCapture,
  type SongSpecialistMemory,
} from "@getpaseo/protocol/song-knowledge";
import type { ProjectMemoryModel } from "@/features/knowledge-and-memory/project-memory";

export interface BotsKnowledgeTarget {
  serverId: string;
  workspaceId: string;
  agentId: string;
  draftId: string;
  dotId: string;
}
export interface BotsKnowledgeClient {
  request(serverId: string, request: SongKnowledgeRequest): Promise<SongKnowledgeResult>;
  isCurrent(): boolean;
}
export interface BotsKnowledgeModelState {
  snapshot: SongKnowledgeSnapshot | null;
  busy: boolean;
  error: string | null;
  /** Uncertain writes retain their exact arguments for an explicit retry, never an automatic replay. */
  pending: SongKnowledgeRequest | null;
}
export function botsKnowledgeError(error: unknown): string {
  return error instanceof Error && /^SONG_KNOWLEDGE_[A-Z_]+$/.test(error.message)
    ? error.message
    : "SONG_KNOWLEDGE_UNAVAILABLE";
}
function freezeCreationGeneration(request: SongKnowledgeRequest, generation: number) {
  if (
    (request.action === "save_memory" ||
      request.action === "record_research" ||
      request.action === "propose_learning") &&
    request.generation === undefined
  )
    return { ...request, generation };
  return request;
}
export function createBotsKnowledgeModel(target: BotsKnowledgeTarget, client: BotsKnowledgeClient) {
  let state: BotsKnowledgeModelState = { snapshot: null, busy: false, error: null, pending: null };
  let generation = 0;
  let active = true;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<BotsKnowledgeModelState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const current = (stamp: number) => active && stamp === generation && client.isCurrent();
  const read = async (stamp: number) => {
    const result = SongKnowledgeResultSchema.parse(
      await client.request(target.serverId, { action: "snapshot", agentId: target.agentId }),
    );
    if (!current(stamp)) return;
    if (
      result.type !== "snapshot" ||
      (result.snapshot.binding &&
        (result.snapshot.binding.dotId !== target.dotId ||
          result.snapshot.binding.agentId !== target.agentId))
    )
      throw new Error("SONG_KNOWLEDGE_DENIED");
    publish({ snapshot: result.snapshot });
  };
  const execute = async (request: SongKnowledgeRequest) => {
    if (!active || state.busy || !client.isCurrent() || request.agentId !== target.agentId)
      return null;
    const stamp = generation;
    const mutation = ![
      "snapshot",
      "recall_memories",
      "list_skills",
      "read_skill",
      "read_capture",
      "preview_cleanup",
    ].includes(request.action);
    // Freeze the host generation once. An uncertain exact request never acquires a fresh generation on retry.
    request = freezeCreationGeneration(request, state.snapshot?.generation ?? 0);
    if (state.pending && JSON.stringify(state.pending) !== JSON.stringify(request)) {
      publish({ error: "SONG_KNOWLEDGE_RESULT_UNCERTAIN" });
      return null;
    }
    publish({ busy: true, error: null, ...(mutation ? { pending: request } : {}) });
    try {
      const result = SongKnowledgeResultSchema.parse(
        await client.request(target.serverId, request),
      );
      if (!current(stamp)) return null;
      if (mutation) publish({ pending: null });
      if (
        ![
          "list_skills",
          "read_skill",
          "read_capture",
          "recall_memories",
          "preview_cleanup",
        ].includes(request.action)
      )
        await read(stamp);
      return current(stamp) ? result : null;
    } catch (error) {
      if (current(stamp)) publish({ error: botsKnowledgeError(error) });
      return null;
    } finally {
      if (current(stamp)) publish({ busy: false });
    }
  };
  return {
    getSnapshot: () => state,
    isActive: () => active && client.isCurrent(),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    execute,
    async refresh() {
      if (!active || state.busy || !client.isCurrent()) return;
      const stamp = generation;
      publish({ busy: true, error: null });
      try {
        await read(stamp);
      } catch (error) {
        if (current(stamp)) publish({ error: botsKnowledgeError(error) });
      } finally {
        if (current(stamp)) publish({ busy: false });
      }
    },
    retry: () => (state.pending ? execute(state.pending) : Promise.resolve(null)),
    /** Dismiss only a known rejected request; an uncertain write must be resolved with its exact identity. */
    acknowledgeRejected() {
      if (
        !state.busy &&
        state.error &&
        [
          "SONG_KNOWLEDGE_INVALID",
          "SONG_KNOWLEDGE_DENIED",
          "SONG_KNOWLEDGE_CONFLICT",
          "SONG_KNOWLEDGE_NOT_ENROLLED",
          "SONG_KNOWLEDGE_REVIEW_CHANGED",
          "SONG_KNOWLEDGE_LIMIT",
          "SONG_KNOWLEDGE_RETIRED",
        ].includes(state.error)
      )
        publish({ pending: null });
    },
    setActive(value: boolean) {
      generation++;
      active = value;
      publish({ busy: false });
    },
  };
}
export type BotsKnowledgeModel = ReturnType<typeof createBotsKnowledgeModel>;

/** Prefer a target-resolving owner over a static legacy project model after picker changes. */
export async function reviewBotsProjectMemory(
  target: BotsKnowledgeTarget,
  memory: SongSpecialistMemory,
  ports: {
    reviewProjectMemory?(target: BotsKnowledgeTarget, memory: SongSpecialistMemory): Promise<void>;
    projectMemory?: ProjectMemoryModel;
  },
): Promise<"external" | "staged" | "unavailable"> {
  if (memory.deleted || memory.origin.dotId !== target.dotId) return "unavailable";
  if (ports.reviewProjectMemory) {
    await ports.reviewProjectMemory({ ...target }, { ...memory, origin: { ...memory.origin } });
    return "external";
  }
  const legacy = ports.projectMemory;
  return legacy &&
    legacy.getState().conversationId === target.agentId &&
    stageBotsMemoryInProjectBrief(memory, legacy)
    ? "staged"
    : "unavailable";
}

export function researchCaptureMarkdown(capture: SongResearchCapture) {
  return [
    `# ${capture.draft.title}`,
    `Query: ${capture.draft.query}`,
    `Outcome: ${capture.draft.status}`,
    `Reported by canonical Amble agent ${capture.origin.agentId} at ${new Date(capture.origin.createdAt).toISOString()}. Source excerpts are agent-reported reference data.`,
    capture.draft.brief,
    ...capture.draft.sources.map(
      (source, index) => `${index + 1}. ${source.title}\n${source.url}\n${source.excerpt}`,
    ),
    ...capture.draft.limitations.map((limitation) => `Limitation: ${limitation}`),
    capture.draft.errorCode ? `Diagnostic: ${capture.draft.errorCode}` : "",
    `Capture: ${capture.id}; digest: ${capture.digest}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
/** Stage in the real project-brief form; its explicit Save and revision owner retain authority. */
export function stageBotsMemoryInProjectBrief(
  memory: SongSpecialistMemory,
  model: ProjectMemoryModel,
): boolean {
  const state = model.getState();
  if (
    !state.active ||
    !state.visible ||
    state.busy ||
    state.status !== "ready" ||
    state.draft.id ||
    state.draft.title ||
    state.draft.text
  )
    return false;
  const text = `${memory.text}\n\nMusic memory ${memory.id}, revision ${memory.revision}; source conversation ${memory.origin.agentId}; saved ${new Date(memory.origin.createdAt).toISOString()}.`;
  if (text.length > 4000 || memory.title.length > 120) return false;
  model.setDraft({ id: null, kind: "decision", title: memory.title, text });
  return model.getState().draft.text === text;
}
