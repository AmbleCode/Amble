import {
  SongKnowledgeResultSchema,
  type SongKnowledgeAnyRequest,
  type SongKnowledgeResult,
  type SongPersonFact,
} from "@getpaseo/protocol/song-knowledge";

/**
 * Shared person-level facts, as the Memory page lists them: facts the Owner adds are shared with all
 * their Bots ("Facts you add are shared with all your Bots"). One computer's
 * store per model; the host only ever answers its Owner.
 */
export type PersonFactsStatus = "loading" | "ready" | "denied" | "error";
/** What a failed action tells the person. Each one is a distinct state in the panel. */
export type PersonFactsFailure = "conflict" | "limit" | "invalid" | "denied" | "unavailable";

export interface PersonFactsState {
  status: PersonFactsStatus;
  facts: SongPersonFact[];
  limit: number;
  busy: boolean;
  /** Set by a failed add, edit, pause or forget; the list stays as it was. */
  failure: PersonFactsFailure | null;
}

export interface PersonFactsClient {
  request(request: SongKnowledgeAnyRequest): Promise<SongKnowledgeResult>;
  /** False once the connection or the host changed; late answers are then dropped. */
  isCurrent(): boolean;
}

const FAILURES: Record<string, PersonFactsFailure> = {
  SONG_KNOWLEDGE_CONFLICT: "conflict",
  SONG_KNOWLEDGE_LIMIT: "limit",
  SONG_KNOWLEDGE_INVALID: "invalid",
  SONG_KNOWLEDGE_DENIED: "denied",
};
export function personFactsFailure(error: unknown): PersonFactsFailure {
  return (error instanceof Error && FAILURES[error.message]) || "unavailable";
}

export function createPersonFactsModel(client: PersonFactsClient, newId: () => string) {
  let state: PersonFactsState = {
    status: "loading",
    facts: [],
    limit: 40,
    busy: false,
    failure: null,
  };
  let active = true;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<PersonFactsState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const live = () => active && client.isCurrent();
  const apply = (result: SongKnowledgeResult) => {
    const parsed = SongKnowledgeResultSchema.parse(result);
    if (parsed.type !== "person-facts") throw new Error("SONG_KNOWLEDGE_UNAVAILABLE");
    publish({ status: "ready", facts: parsed.facts, limit: parsed.limit, failure: null });
  };
  /** Runs one request; a failure keeps the list and reports why. */
  const run = async (request: SongKnowledgeAnyRequest, initial: boolean) => {
    if (!active || state.busy) return false;
    publish({ busy: true, failure: null, ...(initial ? { status: "loading" as const } : {}) });
    try {
      const result = await client.request(request);
      if (!live()) return false;
      apply(result);
      return true;
    } catch (error) {
      if (live()) {
        const failure = personFactsFailure(error);
        // A refused or unreachable list is a page state; a refused write leaves the list as it was.
        if (initial || state.status !== "ready")
          publish({ status: failure === "denied" ? "denied" : "error" });
        else publish({ failure });
      }
      return false;
    } finally {
      if (live()) publish({ busy: false });
    }
  };
  /** A write that lost to a change made elsewhere re-reads the list, then says so. */
  const write = async (request: SongKnowledgeAnyRequest) => {
    const ok = await run(request, false);
    if (!ok && state.failure === "conflict") {
      await run({ action: "person_list" }, false);
      if (live()) publish({ failure: "conflict" });
    }
    return ok;
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Starting (again) re-arms the model, so an effect that re-runs is not left with a dead one. */
    load() {
      active = true;
      state = { ...state, busy: false };
      return run({ action: "person_list" }, true);
    },
    /** `fact` absent adds a new one. Editing and pausing pass the revision the person was shown. */
    save(input: { text: string; enabled: boolean; fact?: SongPersonFact }) {
      const text = input.text.trim();
      if (!text) return Promise.resolve(false);
      return write({
        action: "person_save",
        factId: input.fact?.id ?? newId(),
        expectedRevision: input.fact?.revision ?? null,
        text,
        enabled: input.enabled,
      });
    },
    remove: (fact: SongPersonFact) =>
      write({ action: "person_delete", factId: fact.id, expectedRevision: fact.revision }),
    dismissFailure: () => publish({ failure: null }),
    dispose() {
      active = false;
    },
  };
}
export type PersonFactsModel = ReturnType<typeof createPersonFactsModel>;
