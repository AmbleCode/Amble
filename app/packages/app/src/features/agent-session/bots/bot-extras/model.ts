import { z } from "zod";
import { BotsModelBindingSchema } from "../model";

/**
 * What the Bot screens keep on this device beside the Bots document: playbooks, presets, team
 * instructions, earlier versions of a Bot and saved messages. It is its own document so the
 * host-synced Bots document, and hosts that predate these features, are untouched. Nothing here
 * grants a permission, starts a schedule or installs anything.
 */
const id = z.string().min(1).max(120);

export const PLAYBOOK_LIMIT = 12;
export const PRESET_LIMIT = 32;
export const HISTORY_LIMIT = 20;
export const BOOKMARK_LIMIT = 200;

export const PlaybookSchema = z.strictObject({
  id,
  name: z.string().max(80),
  /** Words or phrases; the playbook joins a new chat whose first message has one of them. */
  triggers: z.array(z.string().min(1).max(80)).max(20),
  steps: z.string().max(8000),
});

export const PresetSchema = z.strictObject({
  id,
  name: z.string().min(1).max(160),
  instructions: z.string().max(16000),
  identity: z.string().max(2000).optional(),
  mascot: z.string().min(1).max(200).optional(),
  playbooks: z.array(PlaybookSchema).max(PLAYBOOK_LIMIT),
});

/** The parts of a Bot a person writes. Computers, models and grants are never versioned. */
export const BotVersionSchema = z.strictObject({
  at: z.number().int().nonnegative(),
  name: z.string().max(160),
  instructions: z.string().max(16000),
  identity: z.string().max(2000).optional(),
  handoffNote: z.string().max(120).optional(),
});

export const BookmarkSchema = z.strictObject({
  id,
  botId: id,
  serverId: id,
  agentId: id,
  messageId: z.string().min(1).max(200),
  role: z.enum(["you", "bot"]),
  /** An excerpt, so the list reads without loading the chat. */
  text: z.string().min(1).max(2000),
  at: z.number().int().nonnegative(),
});

export const BotExtrasSchema = z.strictObject({
  playbooks: z.record(id, z.array(PlaybookSchema).max(PLAYBOOK_LIMIT)),
  presets: z.array(PresetSchema).max(PRESET_LIMIT),
  /** Keyed by project id: what every Bot on that team is told. */
  teamInstructions: z.record(id, z.string().max(8000)),
  history: z.record(id, z.array(BotVersionSchema).max(HISTORY_LIMIT)),
  /** Keyed by draft id: what was added to that new chat, so a retried send adds the same text. */
  draftAdditions: z.record(id, z.string().max(40_000)),
  bookmarks: z.array(BookmarkSchema).max(BOOKMARK_LIMIT),
  /** The model a new Bot on that computer starts with. Unset leaves it to the computer. */
  newBotModel: BotsModelBindingSchema.optional(),
  /** Keyed by project id: the ball the team map draws for the team. */
  teamColors: z.record(id, z.string().max(200)).optional(),
});

export type Playbook = z.infer<typeof PlaybookSchema>;
export type BotPreset = z.infer<typeof PresetSchema>;
export type BotVersion = z.infer<typeof BotVersionSchema>;
export type BotBookmark = z.infer<typeof BookmarkSchema>;
export type BotExtras = z.infer<typeof BotExtrasSchema>;

export const emptyBotExtras = (): BotExtras => ({
  playbooks: {},
  presets: [],
  teamInstructions: {},
  history: {},
  draftAdditions: {},
  bookmarks: [],
});
