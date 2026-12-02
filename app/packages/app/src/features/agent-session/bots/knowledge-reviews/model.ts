import type { DaemonClient, FetchWorkspacesEntry } from "@getpaseo/client/internal/daemon-client";
import type { SongLearningProposal, SongSpecialistMemory } from "@getpaseo/protocol/song-knowledge";
import type { BotsKnowledgeTarget } from "../knowledge";

export type BotsReviewClient = Pick<
  DaemonClient,
  "fetchAgent" | "fetchWorkspaces" | "listProjects"
>;
export interface BotsReviewScope<C extends BotsReviewClient = BotsReviewClient> {
  client: C;
  target: BotsKnowledgeTarget;
  cwd: string;
  projectId: string;
  projectName: string;
  provider: string;
}
export interface BotsReviewScopePorts<C extends BotsReviewClient> {
  getClient(serverId: string): C | null | undefined;
  allowed(target: BotsKnowledgeTarget): boolean;
  projectHint(target: BotsKnowledgeTarget): string | undefined;
}

async function resolveWorkspace(
  client: BotsReviewClient,
  target: BotsKnowledgeTarget,
  hint: string | undefined,
  check: () => void,
): Promise<FetchWorkspacesEntry> {
  let cursor: string | undefined;
  const seen = new Set<string>();
  for (;;) {
    const result = await client.fetchWorkspaces({
      ...(hint ? { filter: { projectId: hint } } : {}),
      page: { limit: 200, ...(cursor ? { cursor } : {}) },
    });
    check();
    const workspace = result.entries.find((entry) => entry.id === target.workspaceId);
    if (workspace) {
      if (workspace.archivingAt) throw new Error("SONG_KNOWLEDGE_PROJECT_UNAVAILABLE");
      return workspace;
    }
    if (!result.pageInfo.hasMore) throw new Error("SONG_KNOWLEDGE_PROJECT_UNAVAILABLE");
    const next = result.pageInfo.nextCursor;
    if (!next || seen.has(next)) throw new Error("SONG_KNOWLEDGE_PROJECT_UNAVAILABLE");
    seen.add(next);
    cursor = next;
  }
}

/** A cached project ID narrows the query; only a fresh host response establishes scope. */
export async function resolveBotsReviewScope<C extends BotsReviewClient>(
  target: BotsKnowledgeTarget,
  ports: BotsReviewScopePorts<C>,
): Promise<BotsReviewScope<C>> {
  const client = ports.getClient(target.serverId);
  const check = () => {
    if (!client || !ports.allowed(target) || ports.getClient(target.serverId) !== client)
      throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
  };
  check();
  const current = await client!.fetchAgent({ agentId: target.agentId, timeout: 10000 });
  check();
  if (
    !current ||
    current.agent.id !== target.agentId ||
    current.agent.workspaceId !== target.workspaceId ||
    current.agent.archivedAt
  )
    throw new Error("SONG_KNOWLEDGE_DENIED");
  const workspace = await resolveWorkspace(client!, target, ports.projectHint(target), check);
  const projects = await client!.listProjects();
  check();
  const project = projects.projects.find((entry) => entry.projectId === workspace.projectId);
  if (!project) throw new Error("SONG_KNOWLEDGE_PROJECT_UNAVAILABLE");
  // Recheck the canonical conversation after directory work. A moved/archived chat cannot inherit the old project.
  const fresh = await client!.fetchAgent({ agentId: target.agentId, timeout: 10000 });
  check();
  if (
    !fresh ||
    fresh.agent.workspaceId !== target.workspaceId ||
    fresh.agent.id !== target.agentId ||
    fresh.agent.cwd !== current.agent.cwd ||
    fresh.agent.archivedAt
  )
    throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
  return {
    client: client!,
    target: { ...target },
    cwd: fresh.agent.cwd,
    provider: fresh.agent.provider,
    projectId: project.projectId,
    projectName: project.projectCustomName ?? project.projectDisplayName,
  };
}

export function assertBotsReviewedMemory(
  target: BotsKnowledgeTarget,
  selected: SongSpecialistMemory,
  current: SongSpecialistMemory | undefined,
) {
  if (
    !current ||
    current.deleted ||
    current.origin.dotId !== target.dotId ||
    current.origin.agentId !== target.agentId ||
    current.id !== selected.id ||
    current.revision !== selected.revision ||
    current.text !== selected.text ||
    current.title !== selected.title
  )
    throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
}
export function assertBotsReviewedSkill(
  target: BotsKnowledgeTarget,
  selected: SongLearningProposal,
  current: SongLearningProposal | undefined,
) {
  if (
    !current ||
    current.kind !== "skill" ||
    current.decision !== "approved" ||
    current.appliedSkill ||
    current.origin.dotId !== target.dotId ||
    current.origin.agentId !== target.agentId ||
    current.id !== selected.id ||
    current.digest !== selected.digest ||
    current.content !== selected.content
  )
    throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
}

export function botsSkillNamespace(title: string) {
  return `song-${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 55) || "reviewed-skill"
  }`;
}
