import { z } from "zod";

/** "Put on my phone": prepare a web app for phones and notify them from this computer. */
export const PhoneAppOperationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("inspect") }),
  z.object({ action: z.literal("apply"), planId: z.string().max(64), confirm: z.literal(true) }),
  z.object({ action: z.literal("check_address"), url: z.string().max(600) }),
  z.object({
    action: z.literal("add_phone"),
    code: z.string().max(4000),
    label: z.string().max(80),
  }),
  z.object({ action: z.literal("remove_phone"), id: z.string().max(64) }),
  z.object({
    action: z.literal("send"),
    title: z.string().min(1).max(120),
    body: z.string().max(600),
  }),
]);

export const PhoneAppStateSchema = z.object({
  kind: z.enum(["vite", "static", "unsupported"]),
  ready: z.boolean(),
  problem: z.string().optional(),
  changes: z.array(z.string()),
  planId: z.string(),
  address: z.string().optional(),
  check: z.enum(["open", "sign_in", "not_ready", "unreachable"]).optional(),
  phones: z.array(z.object({ id: z.string(), label: z.string(), addedAt: z.string() })),
});

export const PhoneAppRequestSchema = z.object({
  type: z.literal("publish.web.phone.request"),
  requestId: z.string(),
  cwd: z.string(),
  operation: PhoneAppOperationSchema,
});

export const PhoneAppResponseSchema = z.object({
  type: z.literal("publish.web.phone.response"),
  payload: z.object({
    requestId: z.string(),
    ok: z.boolean(),
    message: z.string(),
    state: PhoneAppStateSchema.optional(),
  }),
});

export type PhoneAppOperation = z.infer<typeof PhoneAppOperationSchema>;
export type PhoneAppState = z.infer<typeof PhoneAppStateSchema>;
