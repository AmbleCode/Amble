// "New group" on New chat. A group of Bots in Amble is a project with its Coordinator, so this makes
// the project through the same device change the Bots list uses to group Bots: no Space, no grant,
// and the Coordinator is made when the team chat opens.
import { generateDraftId } from "@/stores/draft-keys";
import { dotsRepository as repository } from "../device-store";
import { addGroupProject } from "../project-headings/model";
import { ApiError } from "../seams/errors";

/** The new project's id. The Bots must all be on this device. */
export function startGroup(botIds: readonly string[]): string {
  const projectId = generateDraftId();
  const dots = new Set(repository.getSnapshot().data.dots.map((dot) => dot.id));
  const made =
    botIds.every((id) => dots.has(id)) &&
    repository.change((current) => addGroupProject(current, { projectId, dotIds: botIds }));
  if (!made) {
    throw new ApiError("The group could not be made.", 409, "NEW_GROUP_NOT_SAVED");
  }
  return projectId;
}
