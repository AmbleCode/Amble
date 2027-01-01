import { z } from "zod";

/**
 * `suggest_setup_change`. A Bot may suggest one change to the person's setup: a team, one of its
 * own library skills, or the model new Bots start with. Like the other suggestions it only draws a
 * card. The host keeps nothing and changes nothing; the person reads each card and decides. Modes,
 * approvals, Spaces, computers and connections cannot be suggested here.
 *
 * The idea follows paseo-bots' proposed setup changes (MIT, Copyright (c) 2026 Ondrej Rehacek;
 * full notice: legal/licenses/paseo-bots-MIT.txt). Amble never applies one on its own.
 */
export const SETUP_SUGGESTION_TOOL = "suggest_setup_change";

const name = z.string().trim().min(1).max(160);
const members = z.array(name).max(64);
const instructions = z.string().trim().max(8000).describe("Told to every Bot on the team.");

export const SetupChangeSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("create_team"),
    name,
    members: members.describe("Bot names."),
    instructions: instructions.optional(),
  }),
  z.strictObject({
    type: z.literal("update_team"),
    team: name.describe("The team's current name."),
    name: name.optional().describe("A new name."),
    addMembers: members.optional().describe("Bot names."),
    removeMembers: members.optional().describe("Bot names."),
    instructions: instructions.optional(),
  }),
  z.strictObject({
    type: z.literal("delete_team"),
    team: name.describe("Removes the grouping only; its Bots and chats stay."),
  }),
  z.strictObject({
    type: z.literal("set_skill"),
    skill: name.describe("An installed skill's name."),
    enabled: z.boolean().describe("Whether this skill is on for you."),
  }),
  z.strictObject({
    type: z.literal("set_new_bot_model"),
    provider: z.string().trim().min(1).max(80).describe("A provider id from list_providers."),
    model: z.string().trim().min(1).max(160).describe("A model id from list_models."),
  }),
]);

export const SetupSuggestionInputSchema = z.strictObject({
  change: SetupChangeSchema,
  reason: z.string().trim().min(1).max(500).describe("One or two sentences on why."),
});

export function suggestSetupChange(raw: unknown) {
  const input = SetupSuggestionInputSchema.parse(raw);
  return { kind: "setup_suggestion" as const, ...input };
}
