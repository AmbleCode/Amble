import type { DotsData } from "../model";
import { coordinatedProject } from "../project-board/model";

export type BotsOverviewDestination = "bots" | "projects" | "room" | null;

/**
 * The overview destination that is actually shown. A saved destination applies only while the work
 * it was chosen over is unchanged: a new conversation, or a restore in progress, shows the work.
 *
 * A project room's main area is the new-chat composer. When the Coordinator already has a
 * conversation open, the room must not hide it behind that empty composer (a running Coordinator
 * looked like a blank chat): the conversation is the room's work, and "New task" returns to the
 * composer.
 */
export function shownOverviewDestination(input: {
  restoring: boolean;
  saved: {
    destination: BotsOverviewDestination;
    conversationKey: string | null;
    explicit: boolean;
  };
  conversationKey: string | null;
  tab: DotsData["tab"];
  roomHasConversation: boolean;
  /** A Bot (or its start composer) is selected on first mount and was not explicitly left for overview. */
  selectedBot?: boolean;
}): BotsOverviewDestination {
  const { saved } = input;
  if (
    input.restoring ||
    saved.conversationKey !== input.conversationKey ||
    (!saved.explicit && (input.tab === "spaces" || input.selectedBot)) ||
    (saved.destination === "room" && input.roomHasConversation)
  )
    return null;
  return saved.destination;
}

/** A conversation is open for the Coordinator the project room has selected. */
export function roomHasCoordinatorConversation(
  data: Pick<DotsData, "tab" | "selectedDotId" | "projects">,
  conversationKey: string | null,
): boolean {
  if (!conversationKey || data.tab !== "dots" || !data.selectedDotId) return false;
  return coordinatedProject(data as DotsData, data.selectedDotId) !== null;
}
