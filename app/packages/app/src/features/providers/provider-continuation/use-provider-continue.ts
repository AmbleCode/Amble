import { useCallback, useEffect, useRef, useState } from "react";
import {
  continueErrorCode,
  explainBlockedPlan,
  explainContinueError,
  planContinue,
  type ContinueCurrent,
  type ContinuePlan,
  type ContinueTarget,
} from "./continue-on";

/** The one client method this hook needs, so tests and callers inject a narrow seam. */
export interface ProviderContinueClient {
  continueAgentOnProvider(agentId: string, target: ContinueTarget): Promise<{ provider: string }>;
}

export type ProviderContinueState = "idle" | "pending" | "error" | "unsupported";

export type ProviderContinueOutcome =
  | { status: "switched"; target: ContinueTarget; provider: string }
  /** Refused before anything was sent. */
  | { status: "blocked"; reason: "unsupported-host" | "same-provider" | "busy" }
  | { status: "failed"; code: string; message: string }
  /** A request is already running, or the chat changed while this one was waiting. */
  | { status: "ignored" };

export interface UseProviderContinueInput {
  client: ProviderContinueClient;
  agentId: string;
  /** `server_info.features.providerContinuation` of the chat's host. */
  capabilitySupported: boolean;
  current: ContinueCurrent;
  /** A reply is running or a permission is waiting. The host enforces it; this saves a trip. */
  busy?: boolean;
}

export interface UseProviderContinueResult {
  state: ProviderContinueState;
  errorMessage: string | null;
  /** Diagnostic code for the last failure, for support text and logs. */
  errorCode: string | null;
  request(target: ContinueTarget): Promise<ProviderContinueOutcome>;
  /** Clears an error, for example when the person dismisses it or opens the picker again. */
  clearError(): void;
}

interface View {
  agentId: string;
  state: ProviderContinueState;
  errorMessage: string | null;
  errorCode: string | null;
}

const UNSUPPORTED_MESSAGE = explainBlockedPlan("unsupported-host");

/**
 * Moves one chat to another provider. Picking the model is the person's decision, so nothing asks
 * first. A failure
 * leaves the chat where it was and keeps the explained message. State belongs to the agent it was
 * started for, so an answer arriving after unmount or after the chat changed is dropped.
 */
export function useProviderContinue(input: UseProviderContinueInput): UseProviderContinueResult {
  const { agentId, capabilitySupported } = input;
  const [view, setView] = useState<View>({
    agentId,
    state: "idle",
    errorMessage: null,
    errorCode: null,
  });
  const latest = useRef(input);
  latest.current = input;
  // Bumped when the agent changes and on unmount; a request holds the value it started with.
  const scope = useRef(0);
  const pending = useRef<number | null>(null);

  useEffect(() => {
    scope.current += 1;
    return () => {
      scope.current += 1;
    };
  }, [agentId]);

  const request = useCallback(async (target: ContinueTarget): Promise<ProviderContinueOutcome> => {
    const token = scope.current;
    if (pending.current === token) return { status: "ignored" };
    pending.current = token;
    const stale = () => scope.current !== token;
    const ownAgentId = latest.current.agentId;
    const show = (next: Omit<View, "agentId">) => setView({ agentId: ownAgentId, ...next });
    try {
      const plan = (): ContinuePlan => {
        const now = latest.current;
        return planContinue({
          capabilitySupported: now.capabilitySupported,
          current: now.current,
          target,
          busy: now.busy === true,
        });
      };
      const decision = plan();
      if (decision.status !== "ready") {
        const message = explainBlockedPlan(decision.status);
        show({
          state: decision.status === "unsupported-host" ? "unsupported" : "error",
          errorMessage: message,
          errorCode: null,
        });
        return { status: "blocked", reason: decision.status };
      }
      show({ state: "pending", errorMessage: null, errorCode: null });
      try {
        const result = await latest.current.client.continueAgentOnProvider(
          ownAgentId,
          decision.target,
        );
        if (stale()) return { status: "ignored" };
        show({ state: "idle", errorMessage: null, errorCode: null });
        return { status: "switched", target: decision.target, provider: result.provider };
      } catch (error) {
        if (stale()) return { status: "ignored" };
        const code = continueErrorCode(error);
        const message = explainContinueError(error);
        show({ state: "error", errorMessage: message, errorCode: code });
        return { status: "failed", code, message };
      }
    } finally {
      if (pending.current === token) pending.current = null;
    }
  }, []);

  const clearError = useCallback(() => {
    setView((previous) =>
      previous.state === "error"
        ? { agentId: previous.agentId, state: "idle", errorMessage: null, errorCode: null }
        : previous,
    );
  }, []);

  // State recorded for another chat is not this chat's state.
  const own: View =
    view.agentId === agentId
      ? view
      : { agentId, state: "idle", errorMessage: null, errorCode: null };
  if (!capabilitySupported && own.state !== "pending") {
    return {
      state: "unsupported",
      errorMessage: UNSUPPORTED_MESSAGE,
      errorCode: null,
      request,
      clearError,
    };
  }
  return {
    state: own.state,
    errorMessage: own.errorMessage,
    errorCode: own.errorCode,
    request,
    clearError,
  };
}
