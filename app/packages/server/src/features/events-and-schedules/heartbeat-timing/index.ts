/** Optional timing on a heartbeat's background-work item. */
export interface HeartbeatTiming {
  nextRunAt?: string;
  runInProgress?: boolean;
}

/** The timing a stored schedule can truthfully report. Absent fields mean "not known". */
export function heartbeatTiming(schedule: {
  nextRunAt: string | null;
  runs: ReadonlyArray<{ status: string }>;
}): HeartbeatTiming {
  return {
    ...(schedule.nextRunAt ? { nextRunAt: schedule.nextRunAt } : {}),
    ...(schedule.runs.some((run) => run.status === "running") ? { runInProgress: true } : {}),
  };
}
