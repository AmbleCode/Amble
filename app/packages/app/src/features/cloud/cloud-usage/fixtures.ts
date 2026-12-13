import type { CloudWorkspaceMeter } from "@getpaseo/protocol/cloud-workspaces";

/** Synthetic test evidence only; never imported by the product. */
export function cloudMeterFixture(over: Partial<CloudWorkspaceMeter> = {}): CloudWorkspaceMeter {
  return {
    periodStart: "2026-11-07T15:00:00Z",
    periodEnd: "2026-12-08T15:00:00Z",
    runningSeconds: 45_000,
    includesConservativeIntervals: true,
    retainedDisks: 1,
    retainedStorageGiB: 10,
    allowance: { runningSecondsPerMonth: 360_000, storageGiB: 10 },
    ...over,
  };
}
