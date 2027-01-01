import { randomUUID } from "node:crypto";
import { z } from "zod";
import { BotDocumentSchema, type BotDocument } from "@getpaseo/protocol/bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import {
  ChordsBotAssignmentError,
  ensureChordsBotRow,
  type BotAssignmentStore,
} from "./management.js";
import { MAX_BOT_CREATED_SPACES, type SpaceCreatorStore } from "./space-creators.js";

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

const id = z.string().min(1).max(120);
const name = z.string().trim().min(1).max(160);

/**
 * Projects only group bots and point at a Space; a Space row is empty metadata that grants
 * nothing until a bot is assigned to it. An owner agent may delete a Space that has no host
 * page store; a host-bound Space (which owns pages) is deleted in the Bots screen.
 */
export const ChordsProjectInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), name, spaceId: id.nullable().optional() }),
  z.strictObject({ action: z.literal("rename"), projectId: id, name }),
  z.strictObject({ action: z.literal("set_space"), projectId: id, spaceId: id.nullable() }),
  z.strictObject({ action: z.literal("delete"), projectId: id }),
]);
export type ChordsProjectInput = z.infer<typeof ChordsProjectInputSchema>;

export const ChordsSpaceInputSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"),
    name,
    description: z.string().max(2000).optional(),
  }),
  z.strictObject({
    action: z.literal("update"),
    spaceId: id,
    name: name.optional(),
    description: z.string().max(2000).optional(),
  }),
  z.strictObject({ action: z.literal("delete"), spaceId: id }),
]);
export type ChordsSpaceInput = z.infer<typeof ChordsSpaceInputSchema>;

function parse(document: BotDocument): BotDocument {
  const parsed = BotDocumentSchema.safeParse(document);
  if (!parsed.success) throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_INVALID");
  return parsed.data;
}

function requireSpace(document: BotDocument, spaceId: string | null | undefined) {
  if (spaceId && !document.spaces.some((space) => space.id === spaceId)) {
    throw new ChordsBotAssignmentError("CHORDS_BOT_SPACE_NOT_FOUND");
  }
}

function requireProject(document: BotDocument, projectId: string) {
  if (!document.projects.some((project) => project.id === projectId)) {
    throw new ChordsBotAssignmentError("CHORDS_BOT_PROJECT_NOT_FOUND");
  }
}

export function applyChordsProjectChange(
  document: BotDocument,
  input: ChordsProjectInput,
  newId: () => string = randomUUID,
): { document: BotDocument; projectId: string } {
  if (input.action === "create") {
    requireSpace(document, input.spaceId);
    const projectId = `project-${newId()}`;
    return {
      projectId,
      document: parse({
        ...document,
        projects: [
          ...document.projects,
          { id: projectId, name: input.name, spaceId: input.spaceId ?? null, dotIds: [] },
        ],
      }),
    };
  }
  requireProject(document, input.projectId);
  if (input.action === "delete") {
    return {
      projectId: input.projectId,
      document: parse({
        ...document,
        projects: document.projects.filter((project) => project.id !== input.projectId),
      }),
    };
  }
  if (input.action === "set_space") requireSpace(document, input.spaceId);
  return {
    projectId: input.projectId,
    document: parse({
      ...document,
      projects: document.projects.map((project) => {
        if (project.id !== input.projectId) return project;
        return input.action === "rename"
          ? { ...project, name: input.name }
          : { ...project, spaceId: input.spaceId };
      }),
    }),
  };
}

/** Project membership names bots that the caller may already access; it grants no Space. */
export const ChordsProjectMembersInputSchema = z.strictObject({
  projectId: id,
  action: z.enum(["add", "remove"]),
  agentIds: z.array(id).min(1).max(64),
});
export type ChordsProjectMembersInput = z.infer<typeof ChordsProjectMembersInputSchema>;

export const ChordsProjectStatusInputSchema = z.strictObject({
  projectId: id.optional(),
});
export type ChordsProjectStatusInput = z.infer<typeof ChordsProjectStatusInputSchema>;

export function applyChordsProjectMemberChange(
  document: BotDocument,
  projectId: string,
  dotIds: readonly string[],
  action: "add" | "remove",
): BotDocument {
  requireProject(document, projectId);
  const wanted = new Set(dotIds);
  if (wanted.size === 0) throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_INVALID");
  return parse({
    ...document,
    projects: document.projects.map((project) => {
      if (project.id !== projectId) return project;
      return {
        ...project,
        dotIds:
          action === "add"
            ? [...new Set([...project.dotIds, ...wanted])]
            : project.dotIds.filter((dotId) => !wanted.has(dotId)),
      };
    }),
  });
}

export function applyChordsSpaceChange(
  document: BotDocument,
  input: ChordsSpaceInput,
  newId: () => string = randomUUID,
): { document: BotDocument; spaceId: string } {
  if (input.action === "create") {
    const spaceId = `space-${newId()}`;
    return {
      spaceId,
      document: parse({
        ...document,
        spaces: [
          ...document.spaces,
          { id: spaceId, name: input.name, description: input.description ?? "" },
        ],
      }),
    };
  }
  requireSpace(document, input.spaceId);
  if (input.action === "delete") {
    // A host-bound Space owns pages in the host Pages store; dropping its row would orphan
    // them, so that removal stays in Bots (same guard as the Bots screen's removeEmptySpace).
    if (document.spaces.find((space) => space.id === input.spaceId)?.hostBinding) {
      throw new ChordsBotAssignmentError("CHORDS_BOT_SPACE_HOST_BOUND");
    }
    return {
      spaceId: input.spaceId,
      document: parse({
        ...document,
        spaces: document.spaces.filter((space) => space.id !== input.spaceId),
        projects: document.projects.map((project) =>
          project.spaceId === input.spaceId ? { ...project, spaceId: null } : project,
        ),
        bots: document.bots.map((bot) => {
          const { authorizedSpaceIds, ...rest } = bot;
          return {
            ...rest,
            ...(bot.spaceId === input.spaceId ? { spaceId: null } : {}),
            ...(authorizedSpaceIds
              ? {
                  authorizedSpaceIds: authorizedSpaceIds.filter((value) => value !== input.spaceId),
                }
              : {}),
          };
        }),
      }),
    };
  }
  if (input.name === undefined && input.description === undefined) {
    throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_INVALID");
  }
  return {
    spaceId: input.spaceId,
    document: parse({
      ...document,
      spaces: document.spaces.map((space) =>
        space.id === input.spaceId
          ? {
              ...space,
              ...(input.name === undefined ? {} : { name: input.name }),
              ...(input.description === undefined ? {} : { description: input.description }),
            }
          : space,
      ),
    }),
  };
}

export interface ChordsCallerIdentity {
  agentId: string;
  kind: "owner" | "bot";
  dotId: string | null;
  name: string | null;
  instructions: string | null;
  /** Set for a project Coordinator: the project it may read without being listed as a member. */
  coordinatesProjectId?: string;
}

/** The code stays first so callers that match on it keep working. */
const NOT_MEMBER =
  "BOT_AGENT_SETUP_DENIED: a Bot or project Coordinator may change only a project it belongs to.";

export interface ChordsProjectMemberRow {
  agentId: string;
  dotId: string;
  name: string;
  instructions: string;
  status: string;
  provider: string;
  model: string | null;
}

/**
 * Project grouping is metadata, not a grant (ADR-0118). An owner agent or a Bot may create a
 * project; a Bot may rename or delete only a project it belongs to, and may change membership
 * only for Bots it can already access. Space creation, Space association and Space grants stay
 * owner-only (ADR-0108).
 */
export function registerChordsStructureTools(options: {
  register: Register;
  store: BotAssignmentStore;
  callerIdentity(): Promise<ChordsCallerIdentity>;
  /** Records which Bot created each Space; absent, only owner agents manage Spaces. */
  creators?: SpaceCreatorStore;
  /** Bots the caller may already access, projected as project-member rows. */
  listBots(callerAgentId: string): Promise<ChordsProjectMemberRow[]>;
  /** Re-checks the caller immediately before each read and write. */
  authorize(callerAgentId: string): Promise<boolean>;
}) {
  const { register, store, callerIdentity, listBots, authorize, creators } = options;

  async function write<Result extends { document: BotDocument }>(
    callerId: string,
    mutate: (document: BotDocument) => Result,
  ): Promise<Result & { generation: number }> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!(await authorize(callerId))) throw new Error("BOT_AGENT_SETUP_DENIED");
      const state = await store.read();
      const next = mutate(state.document);
      const saved = await store.write(state.generation, next.document);
      if (saved.type === "saved") return { ...next, generation: saved.generation };
    }
    throw new ChordsBotAssignmentError("CHORDS_BOT_ASSIGNMENT_CONFLICT");
  }

  register(
    "manage_bots_project",
    {
      title: "Manage a Bot project",
      description:
        "Create, rename, point at a Space, or delete one Bots project (a group of bots). A project grants nothing by itself; use assign_bot to put bots in it. Deleting a project removes only the grouping, not its bots. An owner agent may do every action. A Bot may create a project, and may rename or delete only a project it belongs to; pointing a project at a Space stays owner-only. A device-only Bots document must be synced to this computer first.",
      inputSchema: ChordsProjectInputSchema,
    },
    async (raw) => {
      const parsed = ChordsProjectInputSchema.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_BOT_ASSIGNMENT_INVALID");
      const identity = await callerIdentity();
      const input = parsed.data;
      const projectId = input.action === "create" ? null : input.projectId;
      if (
        identity.kind === "bot" &&
        (input.action === "set_space" || (input.action === "create" && input.spaceId))
      ) {
        throw new Error("BOT_AGENT_SETUP_DENIED");
      }
      const saved = await write(identity.agentId, (document) => {
        if (identity.kind === "bot" && projectId) {
          const project = document.projects.find((row) => row.id === projectId);
          if (!project || !project.dotIds.includes(identity.dotId ?? "")) {
            throw new Error(NOT_MEMBER);
          }
        }
        const withRow =
          identity.dotId && identity.name && identity.instructions
            ? ensureChordsBotRow(document, {
                id: identity.dotId,
                name: identity.name,
                instructions: identity.instructions,
              })
            : document;
        const result = applyChordsProjectChange(withRow, input);
        if (identity.kind !== "bot" || input.action !== "create") return result;
        return {
          projectId: result.projectId,
          document: applyChordsProjectMemberChange(
            result.document,
            result.projectId,
            [identity.dotId ?? ""],
            "add",
          ),
        };
      });
      return {
        content: [],
        structuredContent: {
          action: parsed.data.action,
          projectId: saved.projectId,
          generation: saved.generation,
        },
      };
    },
  );
  register(
    "manage_bots_project_members",
    {
      title: "Add or remove Bots in a project",
      description:
        "Add or remove Bots in one existing Bots project. Membership groups bots and grants no Space, model, browser, connection or host access; use assign_bot for a Space grant, which needs the owner's approval while Amble permissions are on. An owner agent may change any project. A Bot may change a project it belongs to, and may add or remove only Bots it can already access. Removing a Bot from a project leaves the Bot, its conversation and its history intact.",
      inputSchema: ChordsProjectMembersInputSchema,
    },
    async (raw) => {
      const parsed = ChordsProjectMembersInputSchema.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_BOT_ASSIGNMENT_INVALID");
      const identity = await callerIdentity();
      const state = await store.read();
      const project = state.document.projects.find((row) => row.id === parsed.data.projectId);
      if (!project) throw new ChordsBotAssignmentError("CHORDS_BOT_PROJECT_NOT_FOUND");
      if (identity.kind === "bot" && !project.dotIds.includes(identity.dotId ?? "")) {
        throw new Error(NOT_MEMBER);
      }
      const accessible = new Map(
        (await listBots(identity.agentId)).map((row) => [row.agentId, row]),
      );
      const seeds = parsed.data.agentIds.map((agentId) => {
        const row = accessible.get(agentId);
        if (!row) throw new ChordsBotAssignmentError("CHORDS_BOT_NOT_FOUND");
        return row;
      });
      const dotIds = seeds.map((row) => row.dotId);
      const saved = await write(identity.agentId, (document) => {
        const withRows = seeds.reduce(
          (next, row) =>
            ensureChordsBotRow(next, {
              id: row.dotId,
              name: row.name,
              instructions: row.instructions,
            }),
          document,
        );
        return {
          document: applyChordsProjectMemberChange(
            withRows,
            parsed.data.projectId,
            dotIds,
            parsed.data.action,
          ),
        };
      });
      return {
        content: [],
        structuredContent: {
          action: parsed.data.action,
          projectId: parsed.data.projectId,
          botIds:
            saved.document.projects.find((row) => row.id === parsed.data.projectId)?.dotIds ?? [],
          generation: saved.generation,
        },
      };
    },
  );
  register(
    "get_bots_project",
    {
      title: "Check a Bot project",
      description:
        "Read one Bots project or every visible project with its member Bots and their current agent status. A Bot sees only projects it belongs to; a project Coordinator also sees the project it coordinates (marked coordinates); an owner agent sees every project. Reading grants no Space page, conversation or host access, and status is the agent's real reported state, not a progress claim.",
      inputSchema: ChordsProjectStatusInputSchema,
    },
    async (raw) => {
      const parsed = ChordsProjectStatusInputSchema.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_BOT_ASSIGNMENT_INVALID");
      const identity = await callerIdentity();
      const state = await store.read();
      const rows = await listBots(identity.agentId);
      const byDotId = new Map(rows.map((row) => [row.dotId, row]));
      const visible =
        identity.kind === "bot"
          ? state.document.projects.filter(
              (project) =>
                project.id === identity.coordinatesProjectId ||
                project.dotIds.includes(identity.dotId ?? ""),
            )
          : state.document.projects;
      if (parsed.data.projectId && !visible.some((row) => row.id === parsed.data.projectId)) {
        throw new ChordsBotAssignmentError("CHORDS_BOT_PROJECT_NOT_FOUND");
      }
      const selected = parsed.data.projectId
        ? visible.filter((row) => row.id === parsed.data.projectId)
        : visible;
      return {
        content: [],
        structuredContent: {
          generation: state.generation,
          projects: selected.map((project) => ({
            id: project.id,
            name: project.name,
            spaceId: project.spaceId,
            spaceName:
              state.document.spaces.find((space) => space.id === project.spaceId)?.name ?? null,
            mine: identity.kind === "bot" && project.dotIds.includes(identity.dotId ?? ""),
            coordinates: project.id === identity.coordinatesProjectId,
            members: project.dotIds.flatMap((dotId) => {
              const row = byDotId.get(dotId);
              return row
                ? [
                    {
                      agentId: row.agentId,
                      dotId: row.dotId,
                      name: row.name,
                      status: row.status,
                      provider: row.provider,
                      model: row.model,
                    },
                  ]
                : [];
            }),
          })),
        },
      };
    },
  );
  register(
    "manage_bots_space",
    {
      title: "Manage a Bot Space",
      description:
        "Create a Space, change its name and description, or delete it. A new Space is empty metadata and no bot may use it until assign_bot authorizes it. Delete removes the Space and clears it from every project and Bot grant (projects and Bots stay). A Space linked to a computer's pages is refused with CHORDS_BOT_SPACE_HOST_BOUND: its pages are removed in Bots. An owner agent may do every action. A Bot may create a Space and delete only a Space it created; it may not rename any Space, and the owner still grants access with assign_bot. Not available to Bots otherwise; a Bot may belong to a project without a Space and still share project status.",
      inputSchema: ChordsSpaceInputSchema,
    },
    async (raw) => {
      const parsed = ChordsSpaceInputSchema.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_BOT_ASSIGNMENT_INVALID");
      const input = parsed.data;
      const identity = await callerIdentity();
      const botDotId = identity.kind === "bot" ? identity.dotId : null;
      if (identity.kind === "bot") {
        // A Bot may create Spaces and delete only the ones it created; never edit or grant.
        if (!creators || !botDotId || input.action === "update") {
          throw new Error("BOT_AGENT_SETUP_DENIED");
        }
        const live = new Set((await store.read()).document.spaces.map((space) => space.id));
        const mine = Object.entries(await creators.read()).filter(
          ([spaceId, dotId]) => dotId === botDotId && live.has(spaceId),
        );
        if (input.action === "delete" && !mine.some(([spaceId]) => spaceId === input.spaceId)) {
          throw new Error("BOT_AGENT_SETUP_DENIED");
        }
        if (input.action === "create" && mine.length >= MAX_BOT_CREATED_SPACES) {
          throw new ChordsBotAssignmentError("CHORDS_BOT_SPACE_LIMIT");
        }
      }
      const saved = await write(identity.agentId, (document) =>
        applyChordsSpaceChange(document, input),
      );
      if (creators && (input.action === "delete" || botDotId)) {
        const live = new Set(saved.document.spaces.map((space) => space.id));
        const next = Object.fromEntries(
          Object.entries({
            ...(await creators.read()),
            ...(input.action === "create" && botDotId ? { [saved.spaceId]: botDotId } : {}),
          }).filter(([spaceId]) => live.has(spaceId)),
        );
        await creators.write(next);
      }
      return {
        content: [],
        structuredContent: {
          action: parsed.data.action,
          spaceId: saved.spaceId,
          generation: saved.generation,
        },
      };
    },
  );
}
