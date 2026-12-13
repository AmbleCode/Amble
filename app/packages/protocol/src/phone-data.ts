import { z } from "zod";

/**
 * Data a person's phone can offer to agents on a host. Each is its own opt-in on the phone and is
 * off until turned on there. The host keeps no copy: it asks the phone each time and passes the
 * answer to the agent that asked.
 */
export const PHONE_DATA_KINDS = [
  "calendar",
  "reminders",
  "contacts",
  "photos",
  "location",
  "placeRules",
  "alarms",
  "focus",
  "shortcuts",
  "health",
] as const;

export type PhoneDataKind = (typeof PHONE_DATA_KINDS)[number];

export interface PhoneDataOperationSpec {
  kind: PhoneDataKind;
  /** A change is confirmed on the phone unless the person let that kind of addition through. */
  change: boolean;
}

/** Every request a host may send, with the opt-in it needs. */
export const PHONE_DATA_OPERATIONS = {
  "calendar.events": { kind: "calendar", change: false },
  "calendar.add": { kind: "calendar", change: true },
  "calendar.update": { kind: "calendar", change: true },
  "calendar.delete": { kind: "calendar", change: true },
  "reminders.list": { kind: "reminders", change: false },
  "reminders.add": { kind: "reminders", change: true },
  "reminders.update": { kind: "reminders", change: true },
  "reminders.complete": { kind: "reminders", change: true },
  "reminders.delete": { kind: "reminders", change: true },
  "contacts.list": { kind: "contacts", change: false },
  "contacts.add": { kind: "contacts", change: true },
  "contacts.update": { kind: "contacts", change: true },
  "contacts.delete": { kind: "contacts", change: true },
  "photos.search": { kind: "photos", change: false },
  // Sending a picture always asks, so it counts as a change.
  "photos.send": { kind: "photos", change: true },
  "location.current": { kind: "location", change: false },
  "location.places": { kind: "location", change: false },
  "location.rules": { kind: "placeRules", change: false },
  "location.rule_add": { kind: "placeRules", change: true },
  "location.rule_delete": { kind: "placeRules", change: true },
  "alarms.list": { kind: "alarms", change: false },
  "alarms.set": { kind: "alarms", change: true },
  "alarms.timer": { kind: "alarms", change: true },
  "alarms.cancel": { kind: "alarms", change: true },
  "focus.status": { kind: "focus", change: false },
  "shortcuts.list": { kind: "shortcuts", change: false },
  "shortcuts.run": { kind: "shortcuts", change: true },
  "health.summary": { kind: "health", change: false },
} as const satisfies Record<string, PhoneDataOperationSpec>;

export type PhoneDataOperation = keyof typeof PHONE_DATA_OPERATIONS;

export function isPhoneDataOperation(value: string): value is PhoneDataOperation {
  return Object.hasOwn(PHONE_DATA_OPERATIONS, value);
}

export function isPhoneDataKind(value: string): value is PhoneDataKind {
  return (PHONE_DATA_KINDS as readonly string[]).includes(value);
}

/** The longest a picture may be once base64 encoded. */
export const PHONE_DATA_IMAGE_MAX_CHARS = 2_000_000;
/** The longest an answer may be as JSON, without its picture. */
export const PHONE_DATA_RESULT_MAX_CHARS = 200_000;

export const PhoneDataOfferSchema = z.object({
  // A string so a host accepts a newer phone and ignores the kinds it does not know.
  kind: z.string().min(1).max(40),
  /** The person also lets agents ask for changes of this kind. */
  write: z.boolean(),
});
export type PhoneDataOffer = z.infer<typeof PhoneDataOfferSchema>;

export const PhoneDataRegisterRequestSchema = z.object({
  type: z.literal("phone.data.register.request"),
  requestId: z.string(),
  deviceName: z.string().min(1).max(80),
  offers: z.array(PhoneDataOfferSchema).min(1).max(40),
});
export const PhoneDataRegisterResponseSchema = z.object({
  type: z.literal("phone.data.register.response"),
  payload: z.object({ requestId: z.string(), subscriptionId: z.string() }),
});

export const PhoneDataExecuteRequestSchema = z.object({
  type: z.literal("phone.data.execute.request"),
  requestId: z.string(),
  agentId: z.string(),
  agentTitle: z.string().max(200).optional(),
  op: z.string().min(1).max(60),
  args: z.record(z.string(), z.unknown()),
  /** The host stops waiting after this many milliseconds. */
  timeoutMs: z.number().int().positive(),
});

export const PhoneDataImageSchema = z.object({
  data: z.string().min(1).max(PHONE_DATA_IMAGE_MAX_CHARS),
  mimeType: z.enum(["image/jpeg", "image/png"]),
});
export type PhoneDataImage = z.infer<typeof PhoneDataImageSchema>;

export const PHONE_DATA_ERROR_CODES = [
  "not_shared",
  "no_permission",
  "declined",
  "not_open",
  "unsupported",
  "invalid",
  "failed",
] as const;

export const PhoneDataResultSchema = z.object({
  requestId: z.string(),
  ok: z.boolean(),
  data: z.unknown().optional(),
  image: PhoneDataImageSchema.optional(),
  error: z.object({ code: z.string().max(40), message: z.string().max(500) }).optional(),
});
export type PhoneDataResult = z.infer<typeof PhoneDataResultSchema>;

export const PhoneDataExecuteResponseSchema = z.object({
  type: z.literal("phone.data.execute.response"),
  payload: PhoneDataResultSchema,
});

export type PhoneDataExecuteRequest = z.infer<typeof PhoneDataExecuteRequestSchema>;
export type PhoneDataExecuteResponse = z.infer<typeof PhoneDataExecuteResponseSchema>;
export type PhoneDataRegisterRequest = z.infer<typeof PhoneDataRegisterRequestSchema>;
