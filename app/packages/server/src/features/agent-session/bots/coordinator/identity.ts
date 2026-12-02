import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import { COORDINATOR_DOT_PREFIX } from "../bot-escalation/index.js";

/** A project's Coordinator, resolved by the host from the owner's Bots document. */
export interface CoordinatorIdentity {
  /** The Coordinator's bot id (`coordinator-<projectId>`). */
  dotId: string;
  projectId: string;
}

type DocumentView = Pick<SongBotDocument, "projects" | "chats">;

/**
 * Which project a Coordinator coordinates, or null when the agent is not a Coordinator.
 *
 * A Coordinator chat started from the Bots screen is an ordinary agent: only `create_bot` stamps
 * the Bots descriptor label, and the Coordinator is not enrolled in the Bots runtime. The only
 * host-side link is the owner's Bots document, where the chat row names the agent and the
 * Coordinator's id. The project must still exist, so a deleted project leaves no Coordinator.
 * Authority is never read from labels, prompts or tool arguments.
 */
export function coordinatorForAgent(
  document: DocumentView,
  agentId: string,
): CoordinatorIdentity | null {
  for (const chat of document.chats) {
    if (chat.agentId !== agentId || !chat.dotId.startsWith(COORDINATOR_DOT_PREFIX)) continue;
    const project = document.projects.find(
      (row) => `${COORDINATOR_DOT_PREFIX}${row.id}`.slice(0, 120) === chat.dotId,
    );
    if (project) return { dotId: chat.dotId, projectId: project.id };
  }
  return null;
}

/** The Coordinator-only tools refuse any other caller with this code. */
export const COORDINATOR_ONLY_ERROR = "CHORDS_COORDINATOR_ONLY";
