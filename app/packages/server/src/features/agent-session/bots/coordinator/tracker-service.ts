import { randomUUID } from "node:crypto";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import type { BotsPageToolPort } from "../pages/index.js";
import { BotsPagesError } from "../pages/index.js";
import { COORDINATOR_ONLY_ERROR, coordinatorForAgent } from "./identity.js";
import type { TeamAgent } from "./team.js";
import {
  applyTrackerOperations,
  parseTrackerPage,
  renderTrackerPage,
  TRACKER_TITLE,
  TrackerError,
  type TrackerEntry,
  type TrackerOperation,
} from "./tracker.js";

type DocumentView = Pick<SongBotDocument, "bots" | "projects" | "spaces" | "chats">;

export interface TrackerPorts {
  readDocument(): Promise<DocumentView>;
  agents(): Promise<readonly TeamAgent[]>;
  pages: BotsPageToolPort;
  now?(): string;
  log?(entry: Record<string, unknown>, message: string): void;
}

export interface ProjectTracker {
  /** Null until the first update creates the page. */
  pageId: string | null;
  revision: number | null;
  entries: TrackerEntry[];
}

const SPACE_NEEDED = (reason: string) =>
  new TrackerError("CHORDS_TRACKER_SPACE_ACCESS_NEEDED", `Space access needed: ${reason}`);

/** A page-store refusal is never an invitation to widen a grant; it only says access is missing. */
function pagesFailure(error: unknown): never {
  if (error instanceof TrackerError) throw error;
  if (error instanceof BotsPagesError) {
    if (error.code === "SONG_PAGES_CONFLICT") throw new TrackerError("CHORDS_TRACKER_CONFLICT");
    if (error.code === "SONG_PAGES_LIMIT") throw new TrackerError("CHORDS_TRACKER_FULL");
    if (error.code === "SONG_PAGES_DENIED" || error.code === "SONG_PAGES_NOT_FOUND")
      throw SPACE_NEEDED("pages are not shared with this conversation");
  }
  throw error;
}

/**
 * The work tracker of a project's Coordinator: one page, in the project's Space, that the tools read
 * and write through the Pages service as the Coordinator's own conversation. It has no store of its
 * own and never creates or widens a Space grant: the owner-approved grant on the Coordinator's row,
 * the Space linked to this computer and the Coordinator's page binding must all exist already.
 */
export function createProjectTracker(ports: TrackerPorts) {
  const now = ports.now ?? (() => new Date().toISOString());

  async function resolve(callerAgentId: string) {
    const document = await ports.readDocument();
    const identity = coordinatorForAgent(document, callerAgentId);
    if (!identity) throw new Error(COORDINATOR_ONLY_ERROR);
    const project = document.projects.find((row) => row.id === identity.projectId);
    const space = project?.spaceId
      ? document.spaces.find((row) => row.id === project.spaceId)
      : null;
    if (!project || !space) throw SPACE_NEEDED("the project has no Space");
    const row = document.bots.find((bot) => bot.id === identity.dotId);
    const authorized = row?.authorizedSpaceIds ?? (row?.spaceId ? [row.spaceId] : []);
    if (!authorized.includes(space.id))
      throw SPACE_NEEDED("the owner has not approved this Space for the Coordinator");
    if (!space.hostBinding) throw SPACE_NEEDED("the Space is not linked to this computer");
    const spaceId = space.hostBinding.spaceId ?? space.id;
    const access = await ports.pages.resolveAccess(callerAgentId);
    if (!access) throw SPACE_NEEDED("this conversation cannot use Space pages");
    try {
      const spaces = await ports.pages.service.execute(access, { action: "list_spaces" });
      if (spaces.type !== "spaces" || !spaces.spaces.some((pageRow) => pageRow.id === spaceId))
        throw SPACE_NEEDED("pages are not shared with this conversation");
    } catch (error) {
      pagesFailure(error);
    }
    return { document, project, access, spaceId };
  }

  async function readPage(access: Awaited<ReturnType<typeof resolve>>["access"], spaceId: string) {
    const listed = await ports.pages.service.execute(access, { action: "list_pages", spaceId });
    if (listed.type !== "pages") throw new TrackerError("CHORDS_TRACKER_INVALID");
    const page = listed.pages.find((row) => row.title === TRACKER_TITLE);
    if (!page) return null;
    const full = await ports.pages.service.execute(access, {
      action: "read_page",
      spaceId,
      pageId: page.id,
    });
    if (full.type !== "page") throw new TrackerError("CHORDS_TRACKER_INVALID");
    return {
      id: full.page.id,
      revision: full.page.revision,
      entries: parseTrackerPage(full.page.content),
    };
  }

  async function get(callerAgentId: string): Promise<ProjectTracker> {
    try {
      const { access, spaceId } = await resolve(callerAgentId);
      const page = await readPage(access, spaceId);
      return page
        ? { pageId: page.id, revision: page.revision, entries: page.entries }
        : { pageId: null, revision: null, entries: [] };
    } catch (error) {
      return pagesFailure(error);
    }
  }

  async function update(
    callerAgentId: string,
    input: {
      requestId: string;
      expectedRevision?: number;
      operations: readonly TrackerOperation[];
    },
  ): Promise<ProjectTracker> {
    try {
      const { document, project, access, spaceId } = await resolve(callerAgentId);
      const agents = await ports.agents();
      const members = new Map(
        project.dotIds.flatMap((botId) => {
          const bot = document.bots.find((row) => row.id === botId);
          return bot ? [[botId, { name: bot.name }] as const] : [];
        }),
      );
      const liveAgents = agents.filter((agent) => !agent.archived);
      const botOf = (agentId: string) => {
        const dotId = readSongAgentDescriptor(
          liveAgents.find((agent) => agent.agentId === agentId)?.labels,
        )?.dotId;
        return dotId && members.has(dotId) ? dotId : null;
      };
      const page = await readPage(access, spaceId);
      if (
        input.expectedRevision !== undefined &&
        input.expectedRevision !== (page?.revision ?? null)
      )
        throw new TrackerError("CHORDS_TRACKER_CONFLICT");
      const entries = applyTrackerOperations(page?.entries ?? [], input.operations, {
        now,
        newId: (index) => `p-${randomUUID().slice(0, 8)}-${index}`,
        member: (botId) => members.get(botId) ?? null,
        botOfAgent: botOf,
        agentOfBot: (botId) =>
          liveAgents.find((agent) => readSongAgentDescriptor(agent.labels)?.dotId === botId)
            ?.agentId ?? null,
      });
      const content = renderTrackerPage(entries);
      const saved = page
        ? await ports.pages.service.execute(access, {
            action: "edit_page",
            requestId: input.requestId,
            spaceId,
            pageId: page.id,
            expectedRevision: page.revision,
            parentId: null,
            title: TRACKER_TITLE,
            content,
          })
        : await ports.pages.service.execute(access, {
            action: "create_page",
            requestId: input.requestId,
            spaceId,
            parentId: null,
            title: TRACKER_TITLE,
            content,
          });
      if (saved.type !== "receipt") throw new TrackerError("CHORDS_TRACKER_INVALID");
      return { pageId: saved.receipt.pageId, revision: saved.receipt.revision, entries };
    } catch (error) {
      return pagesFailure(error);
    }
  }

  /**
   * A delivered handoff updates the tracker, only when the Coordinator's tracker already exists.
   * It never creates the page and never fails the handoff: a missing tracker or Space access is
   * simply not recorded.
   */
  async function recordHandoff(input: {
    askerAgentId: string;
    targetAgentId: string;
    assignmentId: string;
    task: string;
  }): Promise<boolean> {
    try {
      // Only a Coordinator's handoffs reach the tracker; any other asker is not an error.
      if (!coordinatorForAgent(await ports.readDocument(), input.askerAgentId)) return false;
      const { document, project, access, spaceId } = await resolve(input.askerAgentId);
      const page = await readPage(access, spaceId);
      if (!page) return false;
      const agents = await ports.agents();
      const target = agents.find(
        (agent) => agent.agentId === input.targetAgentId && !agent.archived,
      );
      const ownerBotId = readSongAgentDescriptor(target?.labels)?.dotId ?? null;
      if (!ownerBotId || !project.dotIds.includes(ownerBotId)) return false;
      const existing = page.entries.find((entry) => entry.handoffId === input.assignmentId);
      const title = input.task.replace(/\s+/g, " ").trim().slice(0, 160) || "Handed-off piece";
      const entries = applyTrackerOperations(
        page.entries,
        [
          {
            op: "upsert",
            ...(existing ? { id: existing.id } : { title }),
            ownerBotId,
            status: "handed-off",
            handoffId: input.assignmentId,
          },
        ],
        {
          now,
          newId: () => `h-${input.assignmentId.replace(/[^A-Za-z0-9]/g, "").slice(-10)}`,
          member: (botId) => {
            const bot = document.bots.find((row) => row.id === botId);
            return bot && project.dotIds.includes(botId) ? { name: bot.name } : null;
          },
          botOfAgent: () => ownerBotId,
          agentOfBot: () => input.targetAgentId,
        },
      );
      await ports.pages.service.execute(access, {
        action: "edit_page",
        requestId: `handoff-${input.assignmentId}-r${page.revision}`.slice(0, 120),
        spaceId,
        pageId: page.id,
        expectedRevision: page.revision,
        parentId: null,
        title: TRACKER_TITLE,
        content: renderTrackerPage(entries),
      });
      return true;
    } catch (error) {
      ports.log?.(
        { code: "CHORDS_TRACKER_HANDOFF_NOT_RECORDED", error: String(error) },
        "A handoff was not recorded in the project tracker",
      );
      return false;
    }
  }

  return { get, update, recordHandoff };
}

export type ProjectTrackerService = ReturnType<typeof createProjectTracker>;
