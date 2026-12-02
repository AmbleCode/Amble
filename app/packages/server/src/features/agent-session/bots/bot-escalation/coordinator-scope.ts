import type { SongBotDocument } from "@getpaseo/protocol/song-bots";

/** A project Coordinator is identified by its bot id alone (see the app's `projectCoordinatorId`). */
export const COORDINATOR_DOT_PREFIX = "coordinator-";

/**
 * Bots a project Coordinator may hand work to: the project's members. Returns null for any other
 * bot, which keeps the ordinary handoff allowlist. A Coordinator whose project is not in the
 * document gets an empty set, so it fails closed rather than falling back to every bot.
 */
export function coordinatorHandoffScope(
  document: Pick<SongBotDocument, "projects">,
  callerDotId: string,
): ReadonlySet<string> | null {
  if (!callerDotId.startsWith(COORDINATOR_DOT_PREFIX)) return null;
  const project = document.projects.find(
    (row) => `${COORDINATOR_DOT_PREFIX}${row.id}`.slice(0, 120) === callerDotId,
  );
  return new Set(project?.dotIds ?? []);
}
