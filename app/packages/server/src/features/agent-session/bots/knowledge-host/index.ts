import {
  FileBotsKnowledgePersistence,
  BotsKnowledgeError,
  BotsKnowledgeService,
  type BotsKnowledgeAccess,
  type BotsKnowledgeSkills,
  type BotsKnowledgeToolPort,
  type BotsKnowledgePorts,
} from "../knowledge/index.js";
import type { BotsPagesService } from "../pages/index.js";
import type {
  OrchestrationSkills,
  SkillCatalogProject,
} from "../../../../server/orchestration-skills/index.js";

export interface BotsKnowledgeHostPorts {
  agentCeiling?: BotsKnowledgePorts["agentCeiling"];
  directory: string;
  invalidateAgent?(agentId: string): void;
  pages: BotsPagesService;
  authorizeAgent(agentId: string): Promise<boolean>;
  readThreadStamp(agentId: string): Promise<{ epoch: string; sequence: number }>;
  skills?: Pick<OrchestrationSkills, "listCatalog" | "readCatalog" | "saveCatalog">;
  resolveAgentProject(agentId: string): Promise<SkillCatalogProject | undefined>;
  /** Explicit independent learner configuration owner; checked without recursing into knowledge. */
  canDistill?(
    access: BotsKnowledgeAccess,
    learningAgentId: string,
    dotId: string,
  ): Promise<boolean>;
}

export interface BotsThreadStampSources {
  agents: {
    getAgent(agentId: string): unknown;
    hasDurableTimeline(): boolean;
    readCommittedTimeline(agentId: string): Promise<{ epoch: string; sequence: number }>;
    getLoadedTimelineHead(agentId: string): { epoch: string; seq: number } | null;
  };
  saved: {
    getCommittedSnapshot(agentId: string): Promise<{ epoch: string; nextSeq: number }>;
  };
}

/**
 * Reads where a conversation's history stands when it is first connected to a Bot. A loaded agent on
 * a host that saves timelines answers from its committed timeline; on a host that does not, the loaded
 * timeline is the whole history, so its head is the answer. Agents that are not loaded answer from
 * saved history.
 */
export function createBotsThreadStampReader(sources: BotsThreadStampSources) {
  return async (agentId: string): Promise<{ epoch: string; sequence: number }> => {
    if (sources.agents.getAgent(agentId)) {
      if (sources.agents.hasDurableTimeline()) {
        const stamp = await sources.agents.readCommittedTimeline(agentId);
        return { epoch: stamp.epoch, sequence: stamp.sequence };
      }
      const head = sources.agents.getLoadedTimelineHead(agentId);
      if (!head) throw new BotsKnowledgeError("SONG_KNOWLEDGE_UNAVAILABLE");
      return { epoch: head.epoch, sequence: head.seq };
    }
    const snapshot = await sources.saved.getCommittedSnapshot(agentId);
    return { epoch: snapshot.epoch, sequence: snapshot.nextSeq - 1 };
  };
}

/** Narrow composition of host-owned page grants, canonical history and the existing skill catalog. */
export function createBotsKnowledgeHost(ports: BotsKnowledgeHostPorts) {
  const check = async (access: BotsKnowledgeAccess, agentId: string) => {
    if (
      !(await access.authorize()) ||
      !(await ports.authorizeAgent(agentId)) ||
      (access.actor === "agent" && access.agentId !== agentId)
    )
      throw new BotsKnowledgeError("SONG_KNOWLEDGE_DENIED");
  };
  const project = async (access: BotsKnowledgeAccess, agentId: string, requested?: string) => {
    await check(access, agentId);
    const actual = await ports.resolveAgentProject(agentId);
    if (requested && actual?.projectId !== requested)
      throw new BotsKnowledgeError("SONG_KNOWLEDGE_DENIED");
    await check(access, agentId);
    return requested ? actual : undefined;
  };
  const sameProject = (a: SkillCatalogProject | undefined, b: SkillCatalogProject | undefined) =>
    a?.projectId === b?.projectId && a?.rootPath === b?.rootPath;
  const recheckProject = async (
    access: BotsKnowledgeAccess,
    agentId: string,
    requested: string | undefined,
    expected: SkillCatalogProject | undefined,
  ) => {
    if (!sameProject(await project(access, agentId, requested), expected))
      throw new BotsKnowledgeError("SONG_KNOWLEDGE_DENIED");
  };
  const skills: BotsKnowledgeSkills | undefined = ports.skills
    ? {
        list: async (access, agentId) => {
          await check(access, agentId);
          const actual = await ports.resolveAgentProject(agentId);
          await check(access, agentId);
          const rows = await ports.skills!.listCatalog(actual ? [actual] : []);
          await check(access, agentId);
          if (!sameProject(actual, await ports.resolveAgentProject(agentId)))
            throw new BotsKnowledgeError("SONG_KNOWLEDGE_DENIED");
          await check(access, agentId);
          return rows
            .filter(
              (row) => row.editable && (!row.projectId || row.projectId === actual?.projectId),
            )
            .map(({ id, projectId, name, revision }) =>
              Object.assign({ id, name, revision }, projectId ? { projectId } : {}),
            );
        },
        read: async (access, agentId, id, projectId) => {
          const scope = await project(access, agentId, projectId);
          const row = await ports.skills!.readCatalog(id, scope);
          await recheckProject(access, agentId, projectId, scope);
          if (!row || (row.projectId ?? undefined) !== projectId) return null;
          return {
            id: row.id,
            ...(row.projectId ? { projectId: row.projectId } : {}),
            name: row.name,
            revision: row.revision,
            content: row.content,
            editable: row.editable,
          };
        },
        save: async (access, agentId, id, content, expectedRevision, projectId) => {
          if (access.actor !== "owner") throw new BotsKnowledgeError("SONG_KNOWLEDGE_DENIED");
          const scope = await project(access, agentId, projectId);
          const before = await ports.skills!.readCatalog(id, scope);
          if (!before?.editable || (before.projectId ?? undefined) !== projectId)
            throw new BotsKnowledgeError("SONG_KNOWLEDGE_DENIED");
          await recheckProject(access, agentId, projectId, scope);
          const result = await ports.skills!.saveCatalog(id, content, expectedRevision, scope);
          await recheckProject(access, agentId, projectId, scope);
          return { status: result.status, revision: result.detail?.revision ?? null };
        },
      }
    : undefined;
  const service = new BotsKnowledgeService({
    agentCeiling: ports.agentCeiling,
    invalidateAgent: ports.invalidateAgent,
    persistence: new FileBotsKnowledgePersistence(ports.directory),
    skills,
    canDistill: ports.canDistill
      ? async (access, learningAgentId, dotId, sourceAgentId, expectedRevision) => {
          await check(access, learningAgentId);
          if (
            !(await ports.canDistill!(access, learningAgentId, dotId)) ||
            !(await ports.authorizeAgent(sourceAgentId))
          )
            return false;
          const result = await ports.pages.execute(
            {
              ownerId: access.ownerId,
              actor: "owner",
              authorize: async () =>
                (await access.authorize()) && ports.authorizeAgent(sourceAgentId),
            },
            { action: "list_bindings" },
          );
          await check(access, learningAgentId);
          const source =
            result.type === "bindings"
              ? result.bindings.find((row) => row.agentId === sourceAgentId)
              : undefined;
          return Boolean(
            source &&
            source.dotId === dotId &&
            source.revision === expectedRevision &&
            source.spaceIds.length &&
            (await ports.authorizeAgent(sourceAgentId)) &&
            (await ports.canDistill!(access, learningAgentId, dotId)),
          );
        }
      : undefined,
    resolveBinding: async (access, agentId) => {
      await check(access, agentId);
      // Administrative access is internal to this read adapter; only the exact
      // authorized caller's binding leaves the adapter, never the owner directory.
      const result = await ports.pages.execute(
        {
          ownerId: access.ownerId,
          actor: "owner",
          authorize: async () => (await access.authorize()) && ports.authorizeAgent(agentId),
        },
        { action: "list_bindings" },
      );
      await check(access, agentId);
      return result.type === "bindings"
        ? (result.bindings.find((row) => row.agentId === agentId) ?? null)
        : null;
    },
    readThreadStamp: async (access, agentId) => {
      await check(access, agentId);
      const stamp = await ports.readThreadStamp(agentId);
      await check(access, agentId);
      return stamp;
    },
  });
  const tools: BotsKnowledgeToolPort = {
    service,
    resolveAccess: async (agentId) =>
      (await ports.authorizeAgent(agentId))
        ? {
            ownerId: "owner",
            actor: "agent",
            agentId,
            authorize: () => ports.authorizeAgent(agentId),
          }
        : null,
  };
  return { service, tools, skills };
}
