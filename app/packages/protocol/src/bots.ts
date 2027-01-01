import { z } from "zod";
import { BotRunScheduleSchema } from "./bot-creation.js";
import {
  BotHandoffRuleRequestSchema,
  BotHandoffRuleResultSchema,
  BotHandoffRuleSetRequestSchema,
} from "./bot-handoff-rules.js";

const id = z.string().min(1).max(120);
const generation = z.number().int().safe().nonnegative();
/** The wire bound of the global Bot look, shared with the host store and the device cache. */
export const BOT_LOOK_MAX_LENGTH = 64;
/**
 * COMPAT(botLook): the global look is a computer preference (owner decision 2026-11-25,
 * replacing ADR-0175's account RPC). `look` reads it and `set_look` writes it; both ride this
 * optional pair, so no existing `get`/`save` message changes shape for an older peer.
 */
const botLook = z.string().min(1).max(BOT_LOOK_MAX_LENGTH);
/**
 * COMPAT(botChatCreation, ADR-0360): the run schedule chosen for a Bot. It is saved beside the Bots
 * document, not in it, so an older app cannot erase it and an older host can still read its document.
 * The newest `updatedAt` wins.
 */
export const BotRunScheduleSettingsSchema = z.strictObject({
  runSchedule: BotRunScheduleSchema,
  updatedAt: generation,
});
export type BotRunScheduleSettings = z.infer<typeof BotRunScheduleSettingsSchema>;
const policy = z.strictObject({
  research: z.boolean(),
  memory: z.boolean(),
  connectedApps: z.boolean(),
  learning: z.boolean(),
});
/** Which capabilities are on: for one Bot, or as the Bots defaults that limit every Bot. */
export const BotCapabilityPolicySchema = policy;
export type BotCapabilityPolicy = z.infer<typeof BotCapabilityPolicySchema>;
const hostBinding = z.strictObject({
  serverId: id,
  spaceId: id.optional(),
  workspaceId: z.string().min(1).max(4096).nullable().optional(),
});
const computerSource = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("desktop"), screenId: z.string().min(1).max(200) }),
  z.strictObject({
    kind: z.literal("host-app"),
    sourceId: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),
  }),
  z.strictObject({ kind: z.literal("device-browser"), browserId: id }),
  // COMPAT(botHostBrowser): additive; the app saves it only for a host advertising botHostBrowser.
  z.strictObject({ kind: z.literal("host-browser") }),
]);

/** Saved preferences and identity only. None of these references grants host access. */
export const BotSchema = z.strictObject({
  id,
  name: z.string().max(160),
  instructions: z.string().max(16000),
  composerDraftId: id.optional(),
  spaceId: id.nullable(),
  authorizedSpaceIds: z.array(id).max(64).optional(),
  policy: policy.optional(),
  profileBinding: z.strictObject({ serverId: id, profileId: id }).nullable().optional(),
  modelBinding: z
    .strictObject({
      serverId: id,
      provider: z.string().min(1).max(1000),
      model: z.string().max(1000),
    })
    .nullable()
    .optional(),
  computerBinding: z
    .strictObject({
      serverId: id,
      workspaceId: z.string().min(1).max(4096).nullable(),
      source: computerSource.nullable(),
    })
    .refine(
      (binding) =>
        (binding.source?.kind !== "device-browser" && binding.source?.kind !== "host-browser") ||
        !!binding.workspaceId,
    )
    .nullable()
    .optional(),
  avatar: z
    .strictObject({
      url: z.string().max(4096).optional(),
      emoji: z.string().max(100).optional(),
      color: z.string().max(100).optional(),
    })
    .optional(),
  identity: z.string().max(2000).optional(),
  // COMPAT(botPetLibrary): additive icon choice (`pet:<slug>` or `mypet:<id>`); older peers reject
  // the unknown key, so it is projected away for them with `downgradeMascots`.
  mascot: z.string().min(1).max(200).optional(),
  // COMPAT(botHandoffNote): one line saying what to hand this Bot. Older peers reject the unknown
  // key, so it is projected away for them with `downgradeHandoffNotes`; the note is then this
  // device's alone until a host that advertises `botHandoffNote` is connected.
  handoffNote: z.string().max(120).optional(),
  // COMPAT(botCallRules): "call me when" sentences. Older peers reject the unknown key, so it is
  // projected away for them with `downgradeCallRules`.
  callRules: z.array(z.string().min(1).max(200)).max(10).optional(),
});
/**
 * COMPAT(botHostBrowser): peers that predate the host-browser source reject the whole bot list.
 * Project it to "no source" (the saved destination stays unbound) for such peers.
 */
export function downgradeHostBrowserSources<
  T extends { bots: Array<{ computerBinding?: unknown }> },
>(document: T): T {
  if (
    !document.bots.some(
      (bot) =>
        (bot.computerBinding as { source?: { kind?: string } | null } | undefined)?.source?.kind ===
        "host-browser",
    )
  )
    return document;
  return {
    ...document,
    bots: document.bots.map((bot) => {
      const binding = bot.computerBinding as { source?: { kind?: string } | null } | undefined;
      return binding?.source?.kind === "host-browser"
        ? { ...bot, computerBinding: { ...binding, source: null } }
        : bot;
    }),
  };
}
/** COMPAT(botPetLibrary): peers that predate the pet library reject a bot carrying `mascot`. */
export function downgradeMascots<T extends { bots: Array<{ mascot?: unknown }> }>(document: T): T {
  if (!document.bots.some((bot) => bot.mascot !== undefined)) return document;
  return {
    ...document,
    bots: document.bots.map((bot) => {
      const { mascot: _mascot, ...rest } = bot;
      return rest;
    }),
  };
}
/** COMPAT(botCallRules): peers that predate call rules reject a bot carrying them. */
export function downgradeCallRules<T extends { bots: Array<{ callRules?: unknown }> }>(
  document: T,
): T {
  if (!document.bots.some((bot) => bot.callRules !== undefined)) return document;
  return {
    ...document,
    bots: document.bots.map((bot) => {
      const { callRules: _callRules, ...rest } = bot;
      return rest;
    }),
  };
}
/** COMPAT(botHandoffNote): peers that predate the hand-off note reject a bot carrying it. */
export function downgradeHandoffNotes<T extends { bots: Array<{ handoffNote?: unknown }> }>(
  document: T,
): T {
  if (!document.bots.some((bot) => bot.handoffNote !== undefined)) return document;
  return {
    ...document,
    bots: document.bots.map((bot) => {
      const { handoffNote: _handoffNote, ...rest } = bot;
      return rest;
    }),
  };
}
export const BotSpaceSchema = z.strictObject({
  id,
  name: z.string().max(160),
  description: z.string().max(2000),
  hostBinding: hostBinding.nullable().optional(),
});
/** Reference preferences for how a project's Coordinator works; never a grant or permission. */
export const BotProjectCoordinatorSettingsSchema = z.strictObject({
  checkIn: z.enum(["blocked", "milestones", "every-piece"]).optional(),
  staffing: z.enum(["reuse", "propose"]).optional(),
  detail: z.enum(["brief", "standard", "detailed"]).optional(),
});
export const BotProjectSchema = z.strictObject({
  id,
  name: z.string().max(160),
  spaceId: id.nullable(),
  dotIds: z.array(id).max(64),
  coordinatorSettings: BotProjectCoordinatorSettingsSchema.optional(),
});
/** Conversation links, never conversation contents or device-local composer text. */
export const BotChatSchema = z.strictObject({
  draftId: id,
  dotId: id,
  pageId: id.nullable(),
  title: z.string().max(160),
  createdAt: generation,
  serverId: id.nullable(),
  workspaceId: z.string().min(1).max(4096).nullable(),
  agentId: id.nullable(),
  pageRevision: z.number().int().safe().positive().optional(),
  policy: policy.optional(),
});
export const BotDocumentSchema = z
  .strictObject({
    version: z.literal(1),
    bots: z.array(BotSchema).max(64),
    spaces: z.array(BotSpaceSchema).max(64),
    projects: z.array(BotProjectSchema).max(64),
    chats: z.array(BotChatSchema).max(512),
  })
  .superRefine((document, context) => {
    const invalid = () => context.addIssue({ code: "custom", message: "BOTS_INVALID" });
    for (const rows of [document.bots, document.spaces, document.projects])
      if (new Set(rows.map((row) => row.id)).size !== rows.length) invalid();
    if (new Set(document.chats.map((row) => row.draftId)).size !== document.chats.length) invalid();
    const spaces = new Set(document.spaces.map((row) => row.id));
    const bots = new Set(document.bots.map((row) => row.id));
    for (const bot of document.bots) {
      const assigned = bot.authorizedSpaceIds ?? (bot.spaceId ? [bot.spaceId] : []);
      if (
        new Set(assigned).size !== assigned.length ||
        assigned.some((value) => !spaces.has(value)) ||
        (bot.spaceId !== null && (!spaces.has(bot.spaceId) || !assigned.includes(bot.spaceId)))
      )
        invalid();
    }
    for (const project of document.projects)
      if (
        (project.spaceId !== null && !spaces.has(project.spaceId)) ||
        new Set(project.dotIds).size !== project.dotIds.length ||
        project.dotIds.some((value) => !bots.has(value))
      )
        invalid();
    for (const chat of document.chats) if (!bots.has(chat.dotId)) invalid();
  });
/**
 * COMPAT(botExtrasSync): added in 0.2.10. What the Bot screens keep beside the document (playbooks,
 * presets, team instructions, earlier versions, saved messages), as small items in their own host
 * file. Kept apart so an older app, which replaces the whole document, can never drop them. A host
 * stores an item it does not understand untouched.
 */
export const BOT_EXTRAS_ITEM_KEY = /^[a-z][a-z0-9-]{0,30}(\/[^/]{1,130}){0,2}$/;
const extrasItems = z.record(z.string().regex(BOT_EXTRAS_ITEM_KEY), z.unknown());
/**
 * What a reset of one Bot moves aside, by kind. `conversationsKept` are conversations linked from
 * this computer's document that live on another computer and are left alone.
 */
export const BotResetCountsSchema = z.object({
  conversations: generation,
  memories: generation,
  memoriesFormed: generation,
  schedules: generation,
  goals: generation,
  standingApprovals: generation,
  conversationsKept: generation,
});
export type BotResetCounts = z.infer<typeof BotResetCountsSchema>;
export const BotsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("get") }),
  // Atomic document upsert/delete: omitted rows are removed only with a current generation.
  z.strictObject({
    action: z.literal("save"),
    expectedGeneration: generation,
    document: BotDocumentSchema,
  }),
  // COMPAT(botsRemove): explicit Bot removal. A real removal deletes the Bot's schedules; an
  // absent row is not synced and deletes nothing. An older host rejects the unknown action.
  z.strictObject({ action: z.literal("remove"), expectedGeneration: generation, botId: id }),
  // COMPAT(botReset): added in 0.2.10. `reset_plan` only counts; `reset` moves what this computer
  // holds between the owner and one Bot aside. The Bot itself stays. An older host rejects the
  // unknown actions, so the app asks only after `features.botReset`.
  z.strictObject({ action: z.literal("reset_plan"), botId: id }),
  z.strictObject({ action: z.literal("reset"), expectedGeneration: generation, botId: id }),
  // COMPAT(botLook): read and write the computer's global Bot look. An older host rejects
  // the unknown action, so the app asks only after `features.botLook`.
  z.strictObject({ action: z.literal("look") }),
  z.strictObject({ action: z.literal("set_look"), look: botLook }),
  // COMPAT(botChatCreation): an older host rejects the unknown action, so the app asks only after
  // `features.botChatCreation`.
  z.strictObject({ action: z.literal("run_schedule"), botId: id }),
  z.strictObject({
    action: z.literal("set_run_schedule"),
    botId: id,
    saved: BotRunScheduleSettingsSchema,
  }),
  // COMPAT(botHandoffRules): an older host rejects the unknown action, so the app asks only after
  // `features.botHandoffRules`.
  BotHandoffRuleRequestSchema,
  BotHandoffRuleSetRequestSchema,
  // COMPAT(botCapabilityDefaults): added in 0.2.7. The Bots defaults, saved beside the document so
  // an older app cannot erase them. An older host rejects the unknown action, so the app sends them
  // only after `features.botCapabilityDefaults`.
  z.object({ action: z.literal("capability_defaults") }),
  z.object({ action: z.literal("set_capability_defaults"), policy }),
  // COMPAT(botExtrasSync): an older host rejects the unknown actions, so the app asks only after
  // `features.botExtrasSync`. A save names only what changed; `null` removes an item.
  z.object({ action: z.literal("extras") }),
  z.object({
    action: z.literal("save_extras"),
    expectedGeneration: generation,
    changes: extrasItems,
  }),
]);
export const BotsResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("document"), generation, document: BotDocumentSchema }),
  z.strictObject({ type: z.literal("conflict"), generation }),
  // COMPAT(botsRemove): the row is gone and its schedules were deleted before the save.
  z.strictObject({
    type: z.literal("removed"),
    generation,
    document: BotDocumentSchema,
    deletedSchedules: z.number().int().nonnegative(),
  }),
  // COMPAT(botReset): sent only in answer to the two reset actions. `savedTo` is the folder on the
  // computer that holds what was moved aside.
  z.object({ type: z.literal("reset_plan"), botId: id, counts: BotResetCountsSchema }),
  z.object({
    type: z.literal("reset"),
    generation,
    document: BotDocumentSchema,
    counts: BotResetCountsSchema,
    savedTo: z.string().max(4096),
  }),
  // COMPAT(botLook): the stored value, kept exactly as saved; null when this computer has none.
  z.strictObject({ type: z.literal("look"), look: botLook.nullable() }),
  // COMPAT(botChatCreation): what this computer has saved for the Bot; null when nothing was chosen.
  z.strictObject({
    type: z.literal("run_schedule"),
    botId: id,
    saved: BotRunScheduleSettingsSchema.nullable(),
  }),
  // COMPAT(botHandoffRules): sent only in answer to the two handoff rule actions.
  BotHandoffRuleResultSchema,
  // COMPAT(botCapabilityDefaults): null until a device has sent them to this computer.
  z.object({ type: z.literal("capability_defaults"), policy: policy.nullable() }),
  // COMPAT(botExtrasSync): sent only in answer to the two extras actions.
  z.object({ type: z.literal("extras"), generation, items: extrasItems }),
]);
export const BotsSessionRequestSchema = z.strictObject({
  type: z.literal("bot.bots.request"),
  requestId: z.string().min(1).max(200),
  request: BotsRequestSchema,
});
/**
 * Declared by name: inferred, this response pushes the outbound session message union past what the
 * compiler can serialize (TS7056, ADR-0399). The wire shape is unchanged.
 */
export interface BotsSessionResponsePayload {
  requestId: string;
  result: BotsResult | null;
  error:
    | "BOTS_DENIED"
    | "BOTS_INVALID"
    | "BOTS_LIMIT"
    | "BOTS_UNAVAILABLE"
    | "BOTS_NOT_SYNCED"
    | "BOTS_REMOVAL_FAILED"
    | "BOTS_RESET_FAILED"
    | null;
}
const BotsSessionResponsePayloadSchema: z.ZodType<
  BotsSessionResponsePayload,
  BotsSessionResponsePayload
> = z.strictObject({
  requestId: z.string().min(1).max(200),
  result: BotsResultSchema.nullable(),
  error: z
    .enum([
      "BOTS_DENIED",
      "BOTS_INVALID",
      "BOTS_LIMIT",
      "BOTS_UNAVAILABLE",
      "BOTS_NOT_SYNCED",
      "BOTS_REMOVAL_FAILED",
      "BOTS_RESET_FAILED",
    ])
    .nullable(),
});
export interface BotsSessionResponseSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"bot.bots.response">;
    payload: z.ZodType<BotsSessionResponsePayload, BotsSessionResponsePayload>;
  },
  z.core.$strict
> {}
export const BotsSessionResponseSchema: BotsSessionResponseSchemaType = z.strictObject({
  type: z.literal("bot.bots.response"),
  payload: BotsSessionResponsePayloadSchema,
});
export type BotDocument = z.infer<typeof BotDocumentSchema>;
export type BotsRequest = z.infer<typeof BotsRequestSchema>;
export type BotsResult = z.infer<typeof BotsResultSchema>;
