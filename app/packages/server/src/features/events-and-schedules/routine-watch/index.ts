// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { z } from "zod";
import {
  ROUTINE_WATCH_STATE_VERSION,
  WatchFilterSchema,
  WatchStateSchema,
  createEmptyWatchState,
  type WatchFilter,
  type WatchState,
} from "./contracts.js";
import { evaluateRoutineWatch, type RoutineWatchEvaluation } from "./watch.js";
import type { RoutineWatchStore } from "./store.js";

export * from "./contracts.js";
export * from "./watch.js";
export { createRoutineWatchStore, RoutineWatchStoreError } from "./store.js";
export type { RoutineWatchStore, RoutineWatchStoreErrorCode } from "./store.js";

export interface RoutineWatchEvaluateInput {
  current: string | null;
  filter?: WatchFilter | null;
}

export interface RoutineWatchServiceOptions {
  store: RoutineWatchStore;
  now?: () => number;
  ttlMs?: number;
}

export interface RoutineWatchService {
  evaluate(watchId: string, input: RoutineWatchEvaluateInput): Promise<RoutineWatchEvaluation>;
}

const EvaluateInputSchema = z.strictObject({
  current: z.string().nullable(),
  filter: WatchFilterSchema.nullish(),
});

export function createRoutineWatchService(options: RoutineWatchServiceOptions): RoutineWatchService {
  if (
    options.ttlMs !== undefined &&
    (!Number.isFinite(options.ttlMs) || options.ttlMs < 0)
  ) {
    throw new RangeError("Routine watch ttlMs must be a non-negative finite number.");
  }
  const clock = options.now ?? Date.now;
  const ttlMs = options.ttlMs;
  const queues = new Map<string, Promise<void>>();

  async function evaluate(
    watchId: string,
    input: RoutineWatchEvaluateInput,
  ): Promise<RoutineWatchEvaluation> {
    const parsedInput = EvaluateInputSchema.parse(input);
    const state = (await options.store.load(watchId)) ?? createEmptyWatchState();
    const now = z.number().int().nonnegative().parse(clock());
    const result = evaluateRoutineWatch({
      previous: state,
      current: parsedInput.current,
      filter: parsedInput.filter ?? undefined,
      tracked: state.tracked,
      now,
      ...(ttlMs === undefined ? {} : { ttlMs }),
    });
    const nextState: WatchState = WatchStateSchema.parse({
      version: ROUTINE_WATCH_STATE_VERSION,
      lastSnapshot: result.lastSnapshot,
      tracked: result.tracked,
    });
    await options.store.save(watchId, nextState);
    return result;
  }

  return {
    evaluate(watchId, input) {
      const tail = queues.get(watchId) ?? Promise.resolve();
      const run = tail.catch(() => undefined).then(() => evaluate(watchId, input));
      const settled = run.then(
        () => undefined,
        () => undefined,
      );
       queues.set(watchId, settled);
      void settled.finally(() => {
        if (queues.get(watchId) === settled) queues.delete(watchId);
      });
      return run;
    },
  };
}
