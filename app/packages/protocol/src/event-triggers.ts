import { z } from "zod";

// COMPAT(eventTriggers, ADR-0184): the Owner's event triggers (a webhook or a GitHub, Linear or Sentry
// delivery that wakes a Bot). Optional and Owner-only. A host without the feature advertises no flag
// and receives no request; a client without it never sends one. Credentials travel one way each: a
// vendor secret goes to the host in `create` or `set_secret`; a generated token, signing secret and
// delivery path come back once in `issued` and never again. No view carries any of them.

export const EVENT_TRIGGER_MAX = 64;
export const EVENT_TRIGGER_NAME_MAX = 80;
export const EVENT_TRIGGER_INSTRUCTION_MAX = 600;
export const EVENT_TRIGGER_MAX_DAYS = 31;
export const EVENT_TRIGGER_VENDORS = ["github", "linear", "sentry"] as const;

const EventName = z.string().regex(/^[a-z_]{1,40}(\.[a-z_]{1,40})?$/u);
const FilterValue = z.string().trim().min(1).max(100);
export const EventTriggerFiltersSchema = z.strictObject({
  repo: FilterValue.optional(),
  label: FilterValue.optional(),
  project: FilterValue.optional(),
  conclusion: FilterValue.optional(),
});

// COMPAT(eventTriggerSenders): added in 0.2.6. Who may start a GitHub or Linear trigger. A host
// without `features.eventTriggerSenders` cannot hold this and is never sent it; a trigger on such a
// host admits any sender. A host with it admits nobody until the Owner has said who.
export const EVENT_TRIGGER_SENDERS_MAX = 50;
/** GitHub's own names for how an author relates to a repository. */
export const EVENT_TRIGGER_ASSOCIATIONS = [
  "OWNER",
  "MEMBER",
  "COLLABORATOR",
  "CONTRIBUTOR",
  "FIRST_TIME_CONTRIBUTOR",
  "FIRST_TIMER",
  "MANNEQUIN",
  "NONE",
] as const;
export const EventTriggerSendersSchema = z.strictObject({
  /** GitHub logins or Linear user ids. `*` is everyone. An empty list admits nobody. */
  users: z.array(z.string().trim().min(1).max(100)).max(EVENT_TRIGGER_SENDERS_MAX).optional(),
  /** GitHub only. Narrows together with `users` when both are present. */
  associations: z.array(z.enum(EVENT_TRIGGER_ASSOCIATIONS)).min(1).max(8).optional(),
});
export type EventTriggerSenders = z.infer<typeof EventTriggerSendersSchema>;

const Name = z.string().trim().min(1).max(EVENT_TRIGGER_NAME_MAX);
const Instruction = z.string().trim().min(1).max(EVENT_TRIGGER_INSTRUCTION_MAX);
const Days = z.number().int().min(1).max(EVENT_TRIGGER_MAX_DAYS);
/** Both are the Owner's explicit choice; neither has a default anywhere. */
const Mode = z.enum(["ask", "act"]);
const TriggerId = z.string().min(1).max(160);

export const EventTriggerSourceInputSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("webhook") }),
  z.strictObject({
    kind: z.literal("vendor"),
    provider: z.enum(EVENT_TRIGGER_VENDORS),
    /** Write-only: the secret the sender signs with. 8 to 256 characters. */
    secret: z.string().min(8).max(256),
    events: z.array(EventName).min(1).max(16),
    filters: EventTriggerFiltersSchema,
    senders: EventTriggerSendersSchema.optional(),
  }),
]);

export const EventTriggersRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("create"),
    /** The Bot's conversation the trigger wakes. */
    agentId: z.guid(),
    name: Name,
    instruction: Instruction,
    mode: Mode,
    source: EventTriggerSourceInputSchema,
    expiresInDays: Days,
  }),
  /** With no field it re-pins the trigger to the task as it now reads: the Owner's review. */
  z.strictObject({
    action: z.literal("update"),
    id: TriggerId,
    name: Name.optional(),
    instruction: Instruction.optional(),
    /** Vendor triggers only. The Act / Only tell me choice is fixed at creation. */
    events: z.array(EventName).min(1).max(16).optional(),
    filters: EventTriggerFiltersSchema.optional(),
    senders: EventTriggerSendersSchema.optional(),
    expiresInDays: Days.optional(),
  }),
  z.strictObject({ action: z.literal("set_enabled"), id: TriggerId, enabled: z.boolean() }),
  /** A webhook trigger: new token and signing secret, shown once; the trigger is paused. */
  z.strictObject({ action: z.literal("rotate"), id: TriggerId }),
  /** A vendor trigger: replace the write-only secret; the trigger is paused. */
  z.strictObject({
    action: z.literal("set_secret"),
    id: TriggerId,
    secret: z.string().min(8).max(256),
  }),
  z.strictObject({ action: z.literal("delete"), id: TriggerId }),
]);

export const EventTriggerViewSchema = z.object({
  /** The task id of the trigger. It is not the delivery address. */
  id: TriggerId,
  agentId: z.string().max(64),
  name: z.string().max(EVENT_TRIGGER_NAME_MAX),
  instruction: z.string().max(EVENT_TRIGGER_INSTRUCTION_MAX),
  mode: Mode,
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("webhook") }),
    z.object({
      kind: z.literal("vendor"),
      provider: z.enum(EVENT_TRIGGER_VENDORS),
      events: z.array(z.string().max(81)).max(16),
      filters: EventTriggerFiltersSchema,
      /** Absent on a GitHub or Linear trigger until the Owner says who may start it. */
      senders: z.object(EventTriggerSendersSchema.shape).optional(),
      hasSecret: z.literal(true),
    }),
  ]),
  /** on: admits deliveries. paused: Owner turned it off. expired: past its expiry. review: the task
   * changed outside this editor, or nobody has said who may start it, and it needs the Owner's review.
   * gone: the task is no longer active. */
  state: z.enum(["on", "paused", "expired", "review", "gone"]),
  expiresAt: z.string().max(40),
  deliveries: z.number().int().min(0),
  last: z
    .object({
      state: z.enum(["accepted", "settled", "unknown", "expired"]),
      code: z.string().max(80).nullable(),
    })
    .nullable(),
});

export const EventTriggersResultSchema = z.object({
  type: z.literal("triggers"),
  triggers: z.array(EventTriggerViewSchema).max(EVENT_TRIGGER_MAX),
  /** Present only on the answer to `create` and `rotate`. Never returned again. */
  issued: z
    .object({
      id: TriggerId,
      /** Host-relative delivery path. The sender's address is the Owner's own route plus this. */
      path: z.string().max(200),
      /** Generic webhooks only. */
      token: z.string().max(200).optional(),
      signingSecret: z.string().max(200).optional(),
    })
    .optional(),
});

export type EventTriggersRequest = z.infer<typeof EventTriggersRequestSchema>;
export type EventTriggerViewWire = z.infer<typeof EventTriggerViewSchema>;
export type EventTriggersResult = z.infer<typeof EventTriggersResultSchema>;

export const EventTriggersSessionRequestSchema = z.strictObject({
  type: z.literal("event.triggers.manage.request"),
  requestId: z.string().min(1).max(200),
  request: EventTriggersRequestSchema,
});
export const EventTriggersSessionResponseSchema = z.strictObject({
  type: z.literal("event.triggers.manage.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: EventTriggersResultSchema.nullable(),
    /** An EVENT_TRIGGER_* diagnostic code, or EVENT_TRIGGER_UNAVAILABLE. Never carries a secret or sender text. */
    error: z.string().max(80).nullable(),
  }),
});
