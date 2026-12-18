import { z } from "zod";

/** Owner-only presentation state. Absence of sidebarSync keeps existing local behavior. */
export const SIDEBAR_SYNC_MAX_BYTES = 256 * 1024;
export const SIDEBAR_SYNC_MAX_ENTRIES = 2048;
const key = z
  .string()
  .min(1)
  .max(2048)
  .refine((value) => !["__proto__", "prototype", "constructor"].includes(value));
export const SidebarSyncValueSchema = z.union([
  z.boolean(),
  z.string().max(4096),
  z.array(z.string().max(2048)).max(1024),
  z
    .array(
      z
        .object({
          id: z.string().min(1).max(200),
          name: z.string().max(200),
          keys: z.array(z.string().max(2048)).max(1024),
        })
        .strict(),
    )
    .max(256),
  z.null(),
]);
export type SidebarSyncValue = z.infer<typeof SidebarSyncValueSchema>;
export const SidebarSyncEntrySchema = z
  .object({
    value: SidebarSyncValueSchema,
    clock: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    sourceId: z.string().min(1).max(200),
  })
  .strict();
export type SidebarSyncEntry = z.infer<typeof SidebarSyncEntrySchema>;
export const SidebarSyncEntriesSchema = z.preprocess(
  (value, context) => {
    // Zod intentionally omits __proto__ while reading records. Reject the raw
    // reserved keys first instead of silently accepting a different document.
    if (
      value &&
      typeof value === "object" &&
      ["__proto__", "prototype", "constructor"].some((reservedKey) =>
        Object.hasOwn(value, reservedKey),
      )
    ) {
      context.addIssue({ code: "custom", message: "SIDEBAR_SYNC_INVALID" });
    }
    return value;
  },
  z.record(key, SidebarSyncEntrySchema).superRefine((entries, context) => {
    if (
      Object.keys(entries).length > SIDEBAR_SYNC_MAX_ENTRIES ||
      new TextEncoder().encode(JSON.stringify(entries)).byteLength > SIDEBAR_SYNC_MAX_BYTES
    ) {
      context.addIssue({ code: "custom", message: "SIDEBAR_SYNC_INVALID" });
    }
  }),
);
export type SidebarSyncEntries = z.infer<typeof SidebarSyncEntriesSchema>;

/** Pins and list order. They name projects and chats, so only their owner exchanges them. */
export function isSidebarListKey(encoded: string): boolean {
  try {
    const parts: unknown = JSON.parse(encoded);
    return Array.isArray(parts) && (parts[0] === "order" || parts[0] === "pin");
  } catch {
    return false;
  }
}

export function withoutSidebarListEntries(entries: SidebarSyncEntries): SidebarSyncEntries {
  return Object.fromEntries(
    Object.entries(entries).filter(([encoded]) => !isSidebarListKey(encoded)),
  );
}

/** A stable total order also lets clients bridge hosts without stamping an echo. */
export function compareSidebarSyncEntries(left: SidebarSyncEntry, right: SidebarSyncEntry): number {
  if (left.clock !== right.clock) return left.clock < right.clock ? -1 : 1;
  if (left.sourceId === right.sourceId) return 0;
  return left.sourceId < right.sourceId ? -1 : 1;
}

export const SidebarSyncExchangeRequestSchema = z.object({
  type: z.literal("sidebar.sync.exchange.request"),
  requestId: z.string().min(1).max(200),
  changes: SidebarSyncEntriesSchema,
  /** Only used before this host has stored presentation state. */
  seed: SidebarSyncEntriesSchema.optional(),
  /** Pins and list order are exchanged only when asked for. Sent to `sidebarSyncLists` hosts. */
  lists: z.literal(true).optional(),
});
export type SidebarSyncExchangeRequest = z.infer<typeof SidebarSyncExchangeRequestSchema>;
export const SidebarSyncExchangeResponseSchema = z.object({
  type: z.literal("sidebar.sync.exchange.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    entries: SidebarSyncEntriesSchema,
    /** Present when the host accepted this session as its owner's and included pins and order. */
    lists: z.literal(true).optional(),
  }),
});
export type SidebarSyncExchangeResponse = z.infer<typeof SidebarSyncExchangeResponseSchema>;
