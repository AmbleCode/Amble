import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { isDefiniteModelFailure, MODEL_RETRY_WINDOW_MS, modelRetryDelayMs } from "./model-retry";

interface ModelRetryOptions {
  state: ProviderSetupState | undefined;
  busy: boolean;
  error: string;
  models: "idle" | "checking" | "checked" | "failed";
  count: number;
  ready: boolean;
  entry: ProviderSnapshotEntry | undefined;
  clientAvailable: boolean;
  checkRef: RefObject<() => Promise<unknown>>;
}

/** Only the explicit OpenCode installation completion arms this session-owned timer. */
export function useModelRetry({
  state,
  busy,
  error,
  models,
  count,
  ready,
  entry,
  clientAvailable,
  checkRef,
}: ModelRetryOptions) {
  const [starting, setStarting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const deadline = useRef(0);
  const start = useCallback(() => {
    deadline.current = Date.now() + MODEL_RETRY_WINDOW_MS;
    setAttempt(0);
    setStarting(true);
  }, []);
  const modelsMissing = Boolean(
    state?.installed &&
    state.login === "idle" &&
    state.auth !== "required" &&
    !busy &&
    (models === "failed" || (models === "checked" && count === 0)),
  );
  const definiteFailure = isDefiniteModelFailure(entry);
  const settledWithError = !busy && models === "idle" && Boolean(error);
  // The pre-install state stays visible until the post-install check answers.
  const notInstalled = Boolean(state && !state.installed && !busy);
  useEffect(() => {
    if (!starting) return;
    const stop = () => {
      setStarting(false);
      setAttempt(0);
    };
    if (
      ready ||
      !clientAvailable ||
      notInstalled ||
      settledWithError ||
      state?.auth === "required" ||
      state?.login === "failed"
    ) {
      stop();
      return;
    }
    if (!modelsMissing) return;
    if (definiteFailure || Date.now() >= deadline.current) {
      stop();
      return;
    }
    const timer = setTimeout(
      () => {
        if (Date.now() >= deadline.current) {
          stop();
          return;
        }
        // Each completed request can settle to the same visible state. Keep the
        // attempt observable so React still schedules its successor after batching.
        setAttempt((current) => current + 1);
        void checkRef.current();
      },
      Math.min(modelRetryDelayMs(attempt), deadline.current - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [
    starting,
    ready,
    clientAvailable,
    notInstalled,
    settledWithError,
    state?.auth,
    state?.login,
    modelsMissing,
    definiteFailure,
    attempt,
    checkRef,
  ]);
  let startup: "checking" | "waiting" | undefined;
  if (starting && !ready) startup = attempt > 0 || modelsMissing ? "waiting" : "checking";
  return { startup, start };
}
