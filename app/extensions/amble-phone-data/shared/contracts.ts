import { defineRpc, defineSubscription } from "@lyre/plugin";
import { z } from "zod";

/** The longest a picture may be once base64 encoded. */
export const IMAGE_MAX_CHARS = 2_000_000;
/** The longest an answer may be as JSON, without its picture. */
export const RESULT_MAX_CHARS = 200_000;

export const Offer = z.object({
  // A string, so a host accepts a newer phone and passes over kinds it does not know.
  kind: z.string().min(1).max(40),
  write: z.boolean(),
});

export const Request = z.object({
  requestId: z.string(),
  agentId: z.string(),
  agentTitle: z.string().max(200).optional(),
  op: z.string().min(1).max(60),
  args: z.record(z.string(), z.unknown()),
  timeoutMs: z.number().int().positive(),
});

export const Result = z.object({
  requestId: z.string().max(100),
  ok: z.boolean(),
  data: z.unknown().optional(),
  image: z
    .object({
      data: z.string().min(1).max(IMAGE_MAX_CHARS),
      mimeType: z.enum(["image/jpeg", "image/png"]),
    })
    .optional(),
  error: z.object({ code: z.string().max(40), message: z.string().max(500) }).optional(),
});

/** A phone stays subscribed while it shares something; each event is one request to it. */
export const share = defineSubscription({
  name: "phone.share",
  input: z.object({
    /** One per run of the app, so a reconnect replaces the phone's earlier registration. */
    instance: z.string().min(1).max(100),
    deviceName: z.string().min(1).max(80),
    offers: z.array(Offer).min(1).max(40),
  }),
  event: Request,
});

export const answer = defineRpc({
  name: "phone.answer",
  input: Result,
  output: z.object({}),
});
