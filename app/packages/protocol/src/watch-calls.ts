// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit-notifier),
// dashboard/api/watch_tools.py (the grant request and answer fields) at 44945323934240750135a972182239446e792842.
// Modified by Amble: the grant is asked for and answered over the Watch's own encrypted session with the
// computer (a limited device, toggle `watch.calls`); there is no hosted push service, and the call and job
// budgets and the grant-count limits are not copied.
import { z } from "zod";

// COMPAT(watchCalls): added in Amble 0.2.8. What an Apple Watch that holds its own limited device
// (ADR-0426, toggle `watch.calls`) asks of the host while it places a call without the phone:
// a call grant, and the grant's end. A host without the flag receives no request and the Watch
// keeps using the iPhone. Remove the gate once the supported host floor includes it.

/** Longest a grant lives before the Watch renews it. A renewal is never wider than its first grant. */
export const WATCH_GRANT_TTL_MS = 30 * 60 * 1000;

/** What a grant can name. A call is never given a tool outside this list. */
export const WATCH_CALL_TOOLS = ["memory", "jobs", "answer"] as const;
export type WatchCallTool = (typeof WATCH_CALL_TOOLS)[number];

const uuid = z.string().uuid();

export const WatchCallGrantSchema = z.object({
  op: z.literal("grant"),
  tools: z.array(z.enum(WATCH_CALL_TOOLS)).min(1).max(WATCH_CALL_TOOLS.length),
  /** Random per call. Present when the person lets this call read the computer's memory. */
  memoryScope: uuid.optional(),
  /** Whether the call may search memory, not only read its summary. */
  memoryRecall: z.boolean().optional(),
  /** The one or two chats a spoken answer may reach (at most four). */
  answerSessions: z.array(z.string().min(1).max(128)).max(4).optional(),
  /** Whether a spoken answer may allow once or deny a plain tool request there. */
  answerApprovals: z.boolean().optional(),
  /** The grant this one renews. Its scope can only narrow. */
  renews: uuid.optional(),
});

export const WatchCallRevokeSchema = z.object({
  op: z.literal("revoke"),
  grantId: uuid,
});

export const WatchCallOpSchema = z.discriminatedUnion("op", [
  WatchCallGrantSchema,
  WatchCallRevokeSchema,
]);
export type WatchCallOp = z.infer<typeof WatchCallOpSchema>;

export const WatchCallRequestSchema = z.object({
  type: z.literal("watch.call.request"),
  requestId: z.string(),
  call: WatchCallOpSchema,
});

// Named schema types keep the host's outbound message union within what the compiler can
// serialize (TS7056).
type Message<Type extends string, Payload extends z.ZodType> = z.ZodObject<
  { type: z.ZodLiteral<Type>; payload: Payload },
  z.core.$strip
>;

export const WatchCallGrantResultSchema = z.object({
  grantId: uuid,
  tools: z.array(z.enum(WATCH_CALL_TOOLS)),
  /** Host time the grant ends, epoch milliseconds. */
  expiresAt: z.number().int().nonnegative(),
  /** Set only when the memory scope is on for this call. */
  memoryScope: uuid.optional(),
  memoryRecall: z.boolean().optional(),
  answerSessions: z.array(z.string()).optional(),
  answerApprovals: z.boolean().optional(),
});
export type WatchCallGrantResult = z.infer<typeof WatchCallGrantResultSchema>;

const responsePayload = z.object({
  requestId: z.string(),
  /** Present after a grant. */
  grant: WatchCallGrantResultSchema.nullable(),
  /** True after a revoke that ended a live grant. */
  revoked: z.boolean().nullable(),
  /** A bounded code; null when the request was answered. */
  error: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{2,63}$/)
    .nullable(),
});

export interface WatchCallResponseSchemaType extends Message<
  "watch.call.response",
  typeof responsePayload
> {}
export const WatchCallResponseSchema: WatchCallResponseSchemaType = z.object({
  type: z.literal("watch.call.response"),
  payload: responsePayload,
});
