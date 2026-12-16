import type { PetState } from "@/features/agent-session/bots/pets";
import type { BotsProject, Dot, DotChat, DotsData } from "../model";
import { projectCoordinatorId, projectSummary } from "../project-board/model";
import { classifyHubBot, type HubBucket, type HubReason } from "./hub-model";

export interface TeamChat {
  project: BotsProject;
  /** The project's Coordinator; absent until the project room is first opened. */
  coordinator: Dot | null;
  members: Dot[];
  /** From the Coordinator's own agent status, like any bot on the hub. */
  bucket: HubBucket;
  reason: HubReason;
  draft: string | null;
  /** The Coordinator's newest conversation: the one opening the room restores. */
  chat: DotChat | null;
}

/** One entry per project, in the saved project order. */
export function teamChats(
  data: DotsData,
  states: ReadonlyMap<string, PetState>,
  latestChats: ReadonlyMap<string, DotChat>,
): TeamChat[] {
  return (data.projects ?? []).map((project) => {
    const id = projectCoordinatorId(project.id);
    const draft = data.tasks[id]?.trim() || null;
    const { bucket, reason } = classifyHubBot(states.get(id), Boolean(draft));
    return {
      project,
      coordinator: data.dots.find((dot) => dot.id === id) ?? null,
      members: projectSummary(data, project).members,
      bucket,
      reason,
      draft,
      chat: latestChats.get(id) ?? null,
    };
  });
}

/** A chat's start as a date for a card, or null when the time is missing or zero (never 1970). */
export function chatDateLabel(createdAt: number | null | undefined): string | null {
  if (typeof createdAt !== "number" || !Number.isFinite(createdAt) || createdAt <= 0) return null;
  return new Date(createdAt).toLocaleDateString();
}
