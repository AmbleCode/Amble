import { z } from "zod";

const Identifier = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .regex(/^[^\s\p{Cc}]+$/u);
const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/u);
const HttpsUrl = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  });

/**
 * A2A 1.0 peer surface (ADR-0136). One host-wide surface, off until the owner enables it and adds a
 * peer. The token appears once in the create response and is never returned again.
 */
export const A2AStatusRequestSchema = z.object({
  type: z.literal("a2a.status.request"),
  requestId: Id,
});
export const A2AConfigureRequestSchema = z.object({
  type: z.literal("a2a.configure.request"),
  requestId: Id,
  enabled: z.boolean(),
  publicWebhookUrl: HttpsUrl.optional(),
});
export const A2APeersListRequestSchema = z.object({
  type: z.literal("a2a.peers.list.request"),
  requestId: Id,
});
export const A2APeerCreateRequestSchema = z.object({
  type: z.literal("a2a.peers.create.request"),
  requestId: Id,
  peer: z
    .object({
      name: z
        .string()
        .trim()
        .min(1)
        .max(64)
        .regex(/^[a-z0-9][a-z0-9._-]*$/u),
      /** Null means tool-free general chat for this peer. */
      projectId: Identifier.nullable(),
      perMinute: z.number().int().min(1).max(600),
      perDay: z.number().int().min(1).max(100_000),
    })
    .strict(),
});
export const A2APeerRemoveRequestSchema = z.object({
  type: z.literal("a2a.peers.remove.request"),
  requestId: Id,
  peerId: Id,
});

export const A2APeerStatusSchema = z
  .object({
    peerId: Id,
    name: z.string(),
    enabled: z.boolean(),
    projectId: Identifier.nullable(),
    perMinute: z.number().int(),
    perDay: z.number().int(),
    createdAt: z.string().datetime(),
    tasksToday: z.number().int().min(0),
    lastTaskAt: z.string().datetime().optional(),
  })
  .strict();
export type A2APeerStatus = z.infer<typeof A2APeerStatusSchema>;

export const A2AStatusResponseSchema = z.object({
  type: z.literal("a2a.status.response"),
  payload: z.object({
    requestId: Id,
    enabled: z.boolean(),
    publicWebhookUrl: HttpsUrl.optional(),
    /** The path peers call, so the owner can map ingress without guessing. */
    routePath: z.string(),
    peers: z.array(A2APeerStatusSchema).max(100),
  }),
});
export const A2AConfigureResponseSchema = z.object({
  type: z.literal("a2a.configure.response"),
  payload: z.object({ requestId: Id, enabled: z.boolean() }),
});
export const A2APeersListResponseSchema = z.object({
  type: z.literal("a2a.peers.list.response"),
  payload: z.object({
    requestId: Id,
    peers: z.array(A2APeerStatusSchema).max(100),
  }),
});
export const A2APeerCreateResponseSchema = z.object({
  type: z.literal("a2a.peers.create.response"),
  payload: z.object({
    requestId: Id,
    peer: A2APeerStatusSchema,
    /** Shown once. A later list never returns it. */
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
  }),
});
export const A2APeerRemoveResponseSchema = z.object({
  type: z.literal("a2a.peers.remove.response"),
  payload: z.object({ requestId: Id, peerId: Id }),
});
