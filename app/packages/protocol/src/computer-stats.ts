import { z } from "zod";

/** CPU, memory and disk use of the computer a host runs on, for the sidebar row. */
const ComputerStatsSampleSchema = z.object({
  at: z.number(),
  cpuPercent: z.number(),
  memoryPercent: z.number(),
});

const ComputerStatsDiskSchema = z.object({
  mount: z.string(),
  device: z.string(),
  fsType: z.string(),
  totalBytes: z.number(),
  usedBytes: z.number(),
  /** Free space an unprivileged user can still write; excludes blocks reserved for root. */
  availableBytes: z.number(),
});

export const ComputerStatsSchema = z.object({
  hostname: z.string(),
  platform: z.string(),
  uptimeSeconds: z.number(),
  cpuCount: z.number(),
  cpuModel: z.string(),
  loadAverage: z.array(z.number()),
  memory: z.object({ totalBytes: z.number(), usedBytes: z.number() }),
  disks: z.array(ComputerStatsDiskSchema),
  sampleIntervalMs: z.number(),
  current: ComputerStatsSampleSchema,
  history: z.array(ComputerStatsSampleSchema),
});

export type ComputerStats = z.infer<typeof ComputerStatsSchema>;
export type ComputerStatsSample = z.infer<typeof ComputerStatsSampleSchema>;
export type ComputerStatsDisk = z.infer<typeof ComputerStatsDiskSchema>;

export const ComputerStatsGetRequestMessageSchema = z.object({
  type: z.literal("daemon.get_computer_stats.request"),
  requestId: z.string(),
});

export const ComputerStatsGetResponseMessageSchema = z.object({
  type: z.literal("daemon.get_computer_stats.response"),
  payload: z.object({
    requestId: z.string(),
    stats: ComputerStatsSchema.nullable(),
    error: z.string().nullable(),
  }),
});
