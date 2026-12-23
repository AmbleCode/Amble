import { z } from "zod";
import { BotDocumentSchema, type BotDocument } from "@getpaseo/protocol/bots";

/** Generation-bound access to the host-owned Chords document. */
export interface BotAssignmentStore {
  read(): Promise<{ generation: number; document: BotDocument }>;
  write(
    expectedGeneration: number,
    document: BotDocument,
  ): Promise<
    | { type: "saved"; generation: number; document: BotDocument }
    | { type: "conflict"; generation: number }
  >;
}

export type ChordsBotAssignmentErrorCode =
  | "CHORDS_BOT_NOT_FOUND"
  | "CHORDS_BOT_STILL_ACTIVE"
  | "CHORDS_BOT_NOT_SYNCED"
  | "CHORDS_BOT_PROJECT_NOT_FOUND"
  | "CHORDS_BOT_SPACE_NOT_FOUND"
  | "CHORDS_BOT_SPACE_HOST_BOUND"
  | "CHORDS_BOT_SPACE_LIMIT"
  | "CHORDS_BOT_ASSIGNMENT_INVALID"
  | "CHORDS_BOT_ASSIGNMENT_CONFLICT";

export class ChordsBotAssignmentError extends Error {
  constructor(readonly code: ChordsBotAssignmentErrorCode) {
    super(code);
    this.name = "ChordsBotAssignmentError";
  }
}

const id = z.string().min(1).max(120);
const ids = z.array(id).max(64);

/** Objects and Spaces stay owned by Chords; this only names exact rows to change. */
export const ChordsBotAssignmentInputSchema = z
  .strictObject({
    agentId: id.describe("Returned by create_bot or list_bot_assignments."),
    addProjectIds: ids
      .optional()
      .describe("Bots project ids that should include this bot."),
    removeProjectIds: ids
      .optional()
      .describe("Bots project ids that should no longer include this bot."),
    spaceId: id
      .nullable()
      .optional()
      .describe(
        "Default Bots Space for future chats; null clears the default.",
      ),
    authorizeSpaceIds: ids
      .optional()
      .describe("Additional Bots Spaces this bot may use."),
    revokeSpaceIds: ids
      .optional()
      .describe("Bots Spaces to revoke; revoking the default clears it."),
  })
  .refine(
    (value) =>
      value.addProjectIds !== undefined ||
      value.removeProjectIds !== undefined ||
      value.spaceId !== undefined ||
      value.authorizeSpaceIds !== undefined ||
      value.revokeSpaceIds !== undefined,
    { message: "CHORDS_BOT_ASSIGNMENT_EMPTY" },
  );
export type ChordsBotAssignmentInput = z.infer<
  typeof ChordsBotAssignmentInputSchema
>;

function unique(values: readonly string[]) {
  return [...new Set(values)];
}

function requireBot(document: BotDocument, dotId: string) {
  const bot = document.bots.find((row) => row.id === dotId);
  if (!bot) throw new ChordsBotAssignmentError("CHORDS_BOT_NOT_SYNCED");
  return bot;
}

function requireProjects(document: BotDocument, projectIds: readonly string[]) {
  const known = new Set(document.projects.map((project) => project.id));
  for (const projectId of projectIds) {
    if (!known.has(projectId))
      throw new ChordsBotAssignmentError("CHORDS_BOT_PROJECT_NOT_FOUND");
  }
}

function requireSpaces(document: BotDocument, spaceIds: readonly string[]) {
  const known = new Set(document.spaces.map((space) => space.id));
  for (const spaceId of spaceIds) {
    if (!known.has(spaceId))
      throw new ChordsBotAssignmentError("CHORDS_BOT_SPACE_NOT_FOUND");
  }
}

function parse(document: BotDocument): BotDocument {
  const parsed = BotDocumentSchema.safeParse(document);
  if (!parsed.success)
    throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_INVALID");
  return parsed.data;
}

function resolveSpaceAssignment(
  bot: BotDocument["bots"][number],
  input: ChordsBotAssignmentInput,
  grant: readonly string[],
  revoke: readonly string[],
): { spaceId: string | null; authorizedSpaceIds: string[] | undefined } {
  const touchesSpace =
    input.spaceId !== undefined ||
    input.authorizeSpaceIds !== undefined ||
    input.revokeSpaceIds !== undefined;
  if (!touchesSpace) {
    return { spaceId: bot.spaceId, authorizedSpaceIds: bot.authorizedSpaceIds };
  }
  const authorized = new Set(
    bot.authorizedSpaceIds ?? (bot.spaceId ? [bot.spaceId] : []),
  );
  for (const value of grant) authorized.add(value);
  for (const value of revoke) authorized.delete(value);
  let spaceId = bot.spaceId;
  if (input.spaceId !== undefined) {
    spaceId = input.spaceId;
    if (spaceId) authorized.add(spaceId);
  }
  // Revoking the current default Space must not leave an unauthorized default behind.
  if (spaceId !== null && !authorized.has(spaceId)) spaceId = null;
  return { spaceId, authorizedSpaceIds: [...authorized] };
}

/**
 * Assign one Chords bot to projects and Spaces. Every referenced row must already exist in
 * the host Chords document; this never creates projects, Spaces or bots.
 */
export function applyChordsBotAssignment(
  document: BotDocument,
  dotId: string,
  input: ChordsBotAssignmentInput,
): BotDocument {
  const bot = requireBot(document, dotId);
  const add = unique(input.addProjectIds ?? []);
  const remove = unique(input.removeProjectIds ?? []);
  const grant = unique(input.authorizeSpaceIds ?? []);
  const revoke = unique(input.revokeSpaceIds ?? []);
  if (add.some((projectId) => remove.includes(projectId)))
    throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_INVALID");
  if (grant.some((spaceId) => revoke.includes(spaceId)))
    throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_INVALID");
  if (input.spaceId && revoke.includes(input.spaceId))
    throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_INVALID");
  requireProjects(document, [...add, ...remove]);
  requireSpaces(document, [
    ...grant,
    ...revoke,
    ...(input.spaceId ? [input.spaceId] : []),
  ]);

  const { spaceId, authorizedSpaceIds } = resolveSpaceAssignment(
    bot,
    input,
    grant,
    revoke,
  );

  const bots = document.bots.map((row) =>
    row.id === dotId ? { ...row, spaceId, authorizedSpaceIds } : row,
  );
  const projects = document.projects.map((project) => {
    if (add.includes(project.id))
      return { ...project, dotIds: unique([...project.dotIds, dotId]) };
    if (remove.includes(project.id))
      return {
        ...project,
        dotIds: project.dotIds.filter((value) => value !== dotId),
      };
    return project;
  });
  return parse({ ...document, bots, projects });
}

export interface ChordsBotRowSeed {
  id: string;
  name: string;
  instructions: string;
}

/**
 * Adopt a canonical bot into the host-owned Bots document when a project operation references
 * it. A bot created through `create_bot` carries a descriptor but no document row until a
 * client sync; adding the row here makes it immediately assignable. An existing row is never
 * overwritten, because the device/host document keeps its own saved text.
 */
export function ensureChordsBotRow(
  document: BotDocument,
  seed: ChordsBotRowSeed,
): BotDocument {
  if (document.bots.some((bot) => bot.id === seed.id)) return document;
  return parse({
    ...document,
    bots: [
      ...document.bots,
      {
        id: seed.id,
        name: seed.name,
        instructions: seed.instructions,
        spaceId: null,
        authorizedSpaceIds: [],
      },
    ],
  });
}

/** Remove one bot from Chords while retaining its canonical agent conversation and history. */
export function removeChordsBotFromDocument(
  document: BotDocument,
  dotId: string,
): BotDocument {
  requireBot(document, dotId);
  return parse({
    ...document,
    bots: document.bots.filter((bot) => bot.id !== dotId),
    chats: document.chats.filter((chat) => chat.dotId !== dotId),
    projects: document.projects.map((project) =>
      project.dotIds.includes(dotId)
        ? {
            ...project,
            dotIds: project.dotIds.filter((value) => value !== dotId),
          }
        : project,
    ),
  });
}

/** Library pets are stored on a Bot as `mypet:<id>` (the same value the mascot picker writes). */
export const BOT_LIBRARY_PET_PREFIX = "mypet:";

/**
 * Set or clear one Bot's mascot. Pure document change: the caller has already proven the pet is
 * in the owner's library. `null` clears the choice; nothing else on the row is touched.
 */
export function applyChordsBotMascot(
  document: BotDocument,
  dotId: string,
  petId: string | null,
): BotDocument {
  requireBot(document, dotId);
  const bots = document.bots.map((row) => {
    if (row.id !== dotId) return row;
    if (petId === null) {
      const { mascot: _mascot, ...rest } = row;
      return rest;
    }
    return { ...row, mascot: `${BOT_LIBRARY_PET_PREFIX}${petId}` };
  });
  return parse({ ...document, bots });
}

/** Set one Bot's "call me when" rules; an empty list removes the field. */
export function applyBotCallRules(
  document: BotDocument,
  dotId: string,
  rules: readonly string[],
): BotDocument {
  requireBot(document, dotId);
  const bots = document.bots.map((row) => {
    if (row.id !== dotId) return row;
    const { callRules: _callRules, ...rest } = row;
    return rules.length ? { ...rest, callRules: [...rules] } : rest;
  });
  return parse({ ...document, bots });
}

export interface ChordsBotAssignmentRow {
  spaceId: string | null;
  authorizedSpaceIds: string[];
  projectIds: string[];
  synced: boolean;
  /** The Bot's saved icon choice (`mypet:<id>` for a library Pet), or null when it has none. */
  mascot: string | null;
}

/** Read-only projection for one bot id; never grants access to the referenced rows. */
export function chordsBotAssignmentRow(
  document: BotDocument | null,
  dotId: string,
): ChordsBotAssignmentRow {
  const bot = document?.bots.find((row) => row.id === dotId);
  return {
    spaceId: bot?.spaceId ?? null,
    authorizedSpaceIds: bot?.authorizedSpaceIds ?? [],
    projectIds:
      document?.projects
        .filter((project) => project.dotIds.includes(dotId))
        .map((project) => project.id) ?? [],
    synced: Boolean(bot),
    mascot: bot?.mascot ?? null,
  };
}
