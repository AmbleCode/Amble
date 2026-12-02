import { z } from "zod";
import { SongRunScheduleSchema } from "./song-creation.js";

const id = z.string().min(1).max(120);
const generation = z.number().int().safe().nonnegative();
/** The wire bound of the global Bot look, shared with the host store and the device cache. */
export const SONG_BOT_LOOK_MAX_LENGTH = 64;
/**
 * COMPAT(songBotLook): the global look is a computer preference (owner decision 2026-11-25,
 * replacing ADR-0175's account RPC). `look` reads it and `set_look` writes it; both ride this
 * optional pair, so no existing `get`/`save` message changes shape for an older peer.
 */
const botLook = z.string().min(1).max(SONG_BOT_LOOK_MAX_LENGTH);
/**
 * COMPAT(songChatCreation, ADR-0360): the run schedule chosen for a Bot. It is saved beside the Bots
 * document, not in it, so an older app cannot erase it and an older host can still read its document.
 * The newest `updatedAt` wins.
 */
export const SongBotRunScheduleSchema = z.strictObject({
  runSchedule: SongRunScheduleSchema,
  updatedAt: generation,
});
export type SongBotRunSchedule = z.infer<typeof SongBotRunScheduleSchema>;
const policy = z.strictObject({
  research: z.boolean(),
  memory: z.boolean(),
  connectedApps: z.boolean(),
  learning: z.boolean(),
});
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
  // COMPAT(songHostBrowser): additive; the app saves it only for a host advertising songHostBrowser.
  z.strictObject({ kind: z.literal("host-browser") }),
]);

/** Saved preferences and identity only. None of these references grants host access. */
export const SongBotSchema = z.strictObject({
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
  // COMPAT(songPetLibrary): additive icon choice (`pet:<slug>` or `mypet:<id>`); older peers reject
  // the unknown key, so it is projected away for them with `downgradeMascots`.
  mascot: z.string().min(1).max(200).optional(),
});
/**
 * COMPAT(songHostBrowser): peers that predate the host-browser source reject the whole bot list.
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
/** COMPAT(songPetLibrary): peers that predate the pet library reject a bot carrying `mascot`. */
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
export const SongBotSpaceSchema = z.strictObject({
  id,
  name: z.string().max(160),
  description: z.string().max(2000),
  hostBinding: hostBinding.nullable().optional(),
});
export const SongBotProjectSchema = z.strictObject({
  id,
  name: z.string().max(160),
  spaceId: id.nullable(),
  dotIds: z.array(id).max(64),
});
/** Conversation links, never conversation contents or device-local composer text. */
export const SongBotChatSchema = z.strictObject({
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
export const SongBotDocumentSchema = z
  .strictObject({
    version: z.literal(1),
    bots: z.array(SongBotSchema).max(64),
    spaces: z.array(SongBotSpaceSchema).max(64),
    projects: z.array(SongBotProjectSchema).max(64),
    chats: z.array(SongBotChatSchema).max(512),
  })
  .superRefine((document, context) => {
    const invalid = () => context.addIssue({ code: "custom", message: "SONG_BOTS_INVALID" });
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
export const SongBotsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("get") }),
  // Atomic document upsert/delete: omitted rows are removed only with a current generation.
  z.strictObject({
    action: z.literal("save"),
    expectedGeneration: generation,
    document: SongBotDocumentSchema,
  }),
  // COMPAT(songBotsRemove): explicit Bot removal. A real removal deletes the Bot's schedules; an
  // absent row is not synced and deletes nothing. An older host rejects the unknown action.
  z.strictObject({ action: z.literal("remove"), expectedGeneration: generation, botId: id }),
  // COMPAT(songBotLook): read and write the computer's global Bot look. An older host rejects
  // the unknown action, so the app asks only after `features.songBotLook`.
  z.strictObject({ action: z.literal("look") }),
  z.strictObject({ action: z.literal("set_look"), look: botLook }),
  // COMPAT(songChatCreation): an older host rejects the unknown action, so the app asks only after
  // `features.songChatCreation`.
  z.strictObject({ action: z.literal("run_schedule"), botId: id }),
  z.strictObject({
    action: z.literal("set_run_schedule"),
    botId: id,
    saved: SongBotRunScheduleSchema,
  }),
]);
export const SongBotsResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("document"), generation, document: SongBotDocumentSchema }),
  z.strictObject({ type: z.literal("conflict"), generation }),
  // COMPAT(songBotsRemove): the row is gone and its schedules were deleted before the save.
  z.strictObject({
    type: z.literal("removed"),
    generation,
    document: SongBotDocumentSchema,
    deletedSchedules: z.number().int().nonnegative(),
  }),
  // COMPAT(songBotLook): the stored value, kept exactly as saved; null when this computer has none.
  z.strictObject({ type: z.literal("look"), look: botLook.nullable() }),
  // COMPAT(songChatCreation): what this computer has saved for the Bot; null when nothing was chosen.
  z.strictObject({
    type: z.literal("run_schedule"),
    botId: id,
    saved: SongBotRunScheduleSchema.nullable(),
  }),
]);
export const SongBotsSessionRequestSchema = z.strictObject({
  type: z.literal("song.bots.request"),
  requestId: z.string().min(1).max(200),
  request: SongBotsRequestSchema,
});
/**
 * Declared by name: inferred, this response pushes the outbound session message union past what the
 * compiler can serialize (TS7056, ADR-0399). The wire shape is unchanged.
 */
export interface SongBotsSessionResponsePayload {
  requestId: string;
  result: SongBotsResult | null;
  error:
    | "SONG_BOTS_DENIED"
    | "SONG_BOTS_INVALID"
    | "SONG_BOTS_LIMIT"
    | "SONG_BOTS_UNAVAILABLE"
    | "SONG_BOTS_NOT_SYNCED"
    | "SONG_BOTS_REMOVAL_FAILED"
    | null;
}
const SongBotsSessionResponsePayloadSchema: z.ZodType<
  SongBotsSessionResponsePayload,
  SongBotsSessionResponsePayload
> = z.strictObject({
  requestId: z.string().min(1).max(200),
  result: SongBotsResultSchema.nullable(),
  error: z
    .enum([
      "SONG_BOTS_DENIED",
      "SONG_BOTS_INVALID",
      "SONG_BOTS_LIMIT",
      "SONG_BOTS_UNAVAILABLE",
      "SONG_BOTS_NOT_SYNCED",
      "SONG_BOTS_REMOVAL_FAILED",
    ])
    .nullable(),
});
export interface SongBotsSessionResponseSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"song.bots.response">;
    payload: z.ZodType<SongBotsSessionResponsePayload, SongBotsSessionResponsePayload>;
  },
  z.core.$strict
> {}
export const SongBotsSessionResponseSchema: SongBotsSessionResponseSchemaType = z.strictObject({
  type: z.literal("song.bots.response"),
  payload: SongBotsSessionResponsePayloadSchema,
});
export type SongBotDocument = z.infer<typeof SongBotDocumentSchema>;
export type SongBotsRequest = z.infer<typeof SongBotsRequestSchema>;
export type SongBotsResult = z.infer<typeof SongBotsResultSchema>;
