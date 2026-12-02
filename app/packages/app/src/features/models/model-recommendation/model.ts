import type { LocalModelDiagnostic } from "@getpaseo/protocol/local-model-catalog";
import type { LocalModelRecommendationResult } from "@getpaseo/protocol/local-model-recommendation";

export interface ModelRecommendationClient {
  /**
   * Additive handoff: the host client offers hardware-aware local-model fit. Absent on
   * older hosts and in local test clients.
   */
  recommendLocalModel?(input?: { refresh?: boolean }): Promise<LocalModelRecommendationResult>;
}

export interface ModelRecommendationState {
  phase: "idle" | "loading" | "ready" | "error";
  result?: LocalModelRecommendationResult;
  diagnostic?: LocalModelDiagnostic;
}

const unavailable: LocalModelDiagnostic = {
  code: "LOCAL_MODEL_RECOMMENDATION_HOST_UNAVAILABLE",
  message: "We couldn't check this computer's hardware. Reconnect and try again.",
};

/**
 * How long until the host's cached result expires, or `undefined` when no automatic refresh
 * should be scheduled. Only a ready result carries a real expiry: a diagnostic result must
 * not auto-retry, or a persistent failure would loop.
 */
export function recommendationRefreshDelay(
  phase: ModelRecommendationState["phase"],
  expiresAt: string | undefined,
  now: number,
): number | undefined {
  if (phase !== "ready" || !expiresAt) return undefined;
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry)) return undefined;
  return Math.max(0, expiry - now);
}

export function createModelRecommendationModel(client: ModelRecommendationClient) {
  let state: ModelRecommendationState = { phase: "idle" };
  const listeners = new Set<() => void>();
  let generation = 0;
  let closed = false;

  function publish(patch: Partial<ModelRecommendationState>) {
    if (closed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  async function load(force: boolean) {
    if (closed) return;
    const current = ++generation;
    publish({ phase: "loading", diagnostic: undefined });
    try {
      const result = await client.recommendLocalModel?.(force ? { refresh: true } : {});
      if (closed || current !== generation) return;
      if (!result) {
        publish({ phase: "error", diagnostic: unavailable });
        return;
      }
      publish({
        phase: result.diagnostic ? "error" : "ready",
        result,
        diagnostic: result.diagnostic,
      });
    } catch {
      if (!closed && current === generation) publish({ phase: "error", diagnostic: unavailable });
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return state;
    },
    async start() {
      await load(false);
    },
    refresh: () => load(true),
    close() {
      closed = true;
      generation++;
      listeners.clear();
    },
  };
}

export type ModelRecommendationModel = ReturnType<typeof createModelRecommendationModel>;
