import {
  BotKnowledgeResultSchema,
  type BotKnowledgeAnyRequest,
  type BotKnowledgeResult,
  type BotStandingIntent,
} from "@getpaseo/protocol/bot-knowledge";

/**
 * The Owner's list of standing intents ("when X comes up, remind me of Y") with cancel. The host
 * keeps them; this model only reads the list and cancels one.
 */
export type StandingIntentsStatus = "loading" | "ready" | "denied" | "error";
export interface StandingIntentsState {
  status: StandingIntentsStatus;
  intents: BotStandingIntent[];
  busy: boolean;
  /** Set when a cancel failed; the list stays as it was. */
  failed: boolean;
}
export interface StandingIntentsClient {
  request(request: BotKnowledgeAnyRequest): Promise<BotKnowledgeResult>;
  /** False once the connection or the host changed; late answers are then dropped. */
  isCurrent(): boolean;
}

/** Live intents first (they can still fire), finished ones after, each by creation time. */
export const isLiveIntent = (intent: Pick<BotStandingIntent, "status">) =>
  intent.status === "armed" || intent.status === "fired" || intent.status === "pending";

export function createStandingIntentsModel(client: StandingIntentsClient) {
  let state: StandingIntentsState = { status: "loading", intents: [], busy: false, failed: false };
  let active = true;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<StandingIntentsState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const live = () => active && client.isCurrent();
  const run = async (request: BotKnowledgeAnyRequest, initial: boolean) => {
    if (!active || state.busy) return false;
    publish({ busy: true, failed: false, ...(initial ? { status: "loading" as const } : {}) });
    try {
      const result = BotKnowledgeResultSchema.parse(await client.request(request));
      if (!live()) return false;
      if (result.type !== "standing-intents") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
      publish({ status: "ready", intents: result.intents });
      return true;
    } catch (error) {
      if (live()) {
        if (initial || state.status !== "ready")
          publish({
            status:
              error instanceof Error && error.message === "BOT_KNOWLEDGE_DENIED"
                ? "denied"
                : "error",
          });
        else publish({ failed: true });
      }
      return false;
    } finally {
      if (live()) publish({ busy: false });
    }
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load() {
      active = true;
      state = { ...state, busy: false };
      return run({ action: "intent_list" }, true);
    },
    cancel: (intent: Pick<BotStandingIntent, "id">) =>
      run({ action: "intent_cancel", intentId: intent.id }, false),
    dispose() {
      active = false;
    },
  };
}
export type StandingIntentsModel = ReturnType<typeof createStandingIntentsModel>;
