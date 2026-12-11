// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AggregateLoadState, AggregatedSchedule } from "@/schedules/aggregated-schedules";

/** The loaded list without the messages the Waiting section already shows. */
export function withoutWaiting(
  loadState: AggregateLoadState<AggregatedSchedule>,
  waitingKeys: ReadonlySet<string>,
): AggregateLoadState<AggregatedSchedule> {
  if (loadState.status !== "loaded") return loadState;
  return {
    ...loadState,
    data: loadState.data.filter((item) => !waitingKeys.has(`${item.serverId}:${item.id}`)),
  };
}

export type SchedulesScreenBodyState =
  | { kind: "loading" }
  | { kind: "load-error" }
  | { kind: "empty" }
  | { kind: "content" };

export function resolveSchedulesScreenBodyState(input: {
  loadState: AggregateLoadState<AggregatedSchedule>;
  showLoadError: boolean;
}): SchedulesScreenBodyState {
  if (input.showLoadError) {
    return { kind: "load-error" };
  }
  if (input.loadState.status === "connecting" || input.loadState.status === "loading") {
    return { kind: "loading" };
  }
  if (input.loadState.data.length === 0) {
    return { kind: "empty" };
  }
  return { kind: "content" };
}
