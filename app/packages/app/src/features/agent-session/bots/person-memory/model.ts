import {
  BotKnowledgeResultSchema,
  EVERY_BOT_INSTRUCTIONS_ID,
  type BotKnowledgeAnyRequest,
  type BotKnowledgeResult,
  type BotPersonFact,
} from "@getpaseo/protocol/bot-knowledge";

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
  facts: BotPersonFact[];
  /** The owner's "Instructions for every Bot", kept apart from the facts. */
  everyBot: BotPersonFact | null;
  limit: number;
  busy: boolean;
  /** Set by a failed add, edit, pause or forget; the list stays as it was. */
  failure: PersonFactsFailure | null;
}

export interface PersonFactsClient {
  request(request: BotKnowledgeAnyRequest): Promise<BotKnowledgeResult>;
  /** False once the connection or the host changed; late answers are then dropped. */
  isCurrent(): boolean;
}

const FAILURES: Record<string, PersonFactsFailure> = {
  BOT_KNOWLEDGE_CONFLICT: "conflict",
  BOT_KNOWLEDGE_LIMIT: "limit",
  BOT_KNOWLEDGE_INVALID: "invalid",
  BOT_KNOWLEDGE_DENIED: "denied",
};
export function personFactsFailure(error: unknown): PersonFactsFailure {
  return (error instanceof Error && FAILURES[error.message]) || "unavailable";
}

export function createPersonFactsModel(client: PersonFactsClient, newId: () => string) {
  let state: PersonFactsState = {
    status: "loading",
    facts: [],
    everyBot: null,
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
  const apply = (result: BotKnowledgeResult) => {
    const parsed = BotKnowledgeResultSchema.parse(result);
    if (parsed.type !== "person-facts") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    const everyBot = parsed.facts.find((fact) => fact.id === EVERY_BOT_INSTRUCTIONS_ID) ?? null;
    publish({
      status: "ready",
      facts: parsed.facts.filter((fact) => fact !== everyBot),
      everyBot,
      // The instructions take one of the computer's places.
      limit: parsed.limit - (everyBot ? 1 : 0),
      failure: null,
    });
  };
  /** Runs one request; a failure keeps the list and reports why. */
  const run = async (request: BotKnowledgeAnyRequest, initial: boolean) => {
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
  const write = async (request: BotKnowledgeAnyRequest) => {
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
    save(input: { text: string; enabled: boolean; fact?: BotPersonFact }) {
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
    /** Empty text removes the instructions. */
    saveInstructions(input: string) {
      const text = input.trim();
      const current = state.everyBot;
      if (!text && !current) return Promise.resolve(true);
      if (!text)
        return write({
          action: "person_delete",
          factId: EVERY_BOT_INSTRUCTIONS_ID,
          expectedRevision: current!.revision,
        });
      return write({
        action: "person_save",
        factId: EVERY_BOT_INSTRUCTIONS_ID,
        expectedRevision: current?.revision ?? null,
        text,
        enabled: true,
      });
    },
    remove: (fact: BotPersonFact) =>
      write({ action: "person_delete", factId: fact.id, expectedRevision: fact.revision }),
    dismissFailure: () => publish({ failure: null }),
    dispose() {
      active = false;
    },
  };
}
export type PersonFactsModel = ReturnType<typeof createPersonFactsModel>;

/** True when every searched word appears in one of the texts, ignoring case. */
export function matchesMemorySearch(query: string, ...texts: string[]): boolean {
  const haystack = texts.join("\n").toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
