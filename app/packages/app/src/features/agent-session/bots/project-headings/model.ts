// Heading rules: a heading is a Bots project, so there is no second grouping, a bot can sit under several
// headings, and identity is the project id rather than a name.
import { addBotsProject, assignProjectBot, editBotsProject } from "../actions";
import type { HubItem } from "../bots-overview/hub-model";
import type { BotsProject, DotsData } from "../model";
import { projectCoordinatorId } from "../project-board/model";

/** The heading for resting bots that belong to no project. Project ids never contain a control character. */
export const OTHER_HEADING = "\u0001other";

export interface ProjectHeading {
  /** The project id, or `OTHER_HEADING`. */
  key: string;
  project: BotsProject | null;
  items: HubItem[];
}

/**
 * The resting bots under their projects, in the saved project order, with bots in no project last.
 * A project's Coordinator is never one of its saved members, so it is placed by its id, first under
 * its heading. A project with no resting member has no heading. Null when no resting bot is in a project: the hub
 * then draws one list, as it does without projects.
 */
export function projectHeadings(
  resting: readonly HubItem[],
  projects: readonly BotsProject[],
): ProjectHeading[] | null {
  const filed = new Set<string>();
  const headings: ProjectHeading[] = [];
  for (const project of projects) {
    const coordinatorId = projectCoordinatorId(project.id);
    const members = new Set(project.dotIds);
    const items = [
      ...resting.filter((item) => item.dot.id === coordinatorId),
      ...resting.filter((item) => item.dot.id !== coordinatorId && members.has(item.dot.id)),
    ];
    if (!items.length) continue;
    for (const item of items) filed.add(item.dot.id);
    headings.push({ key: project.id, project, items });
  }
  if (!headings.length) return null;
  const rest = resting.filter((item) => !filed.has(item.dot.id));
  if (rest.length) headings.push({ key: OTHER_HEADING, project: null, items: rest });
  return headings;
}

/**
 * Moves a project one place among the shown headings. The saved project order is the heading order,
 * so team chats follow it too. Nothing about the project, its members or its Space changes.
 */
export function moveBotsProject(
  data: DotsData,
  projectId: string,
  step: -1 | 1,
  shown: readonly string[],
): DotsData {
  const projects = data.projects ?? [];
  const index = shown.indexOf(projectId);
  const neighbour = index < 0 ? undefined : shown[index + step];
  const moving = projects.find((project) => project.id === projectId);
  if (!neighbour || !moving) return data;
  const others = projects.filter((project) => project.id !== projectId);
  const target = others.findIndex((project) => project.id === neighbour);
  if (target < 0) return data;
  const at = step < 0 ? target : target + 1;
  return { ...data, projects: [...others.slice(0, at), moving, ...others.slice(at)] };
}

/**
 * Creates a project holding one bot. It gets no Space, so grouping a bot grants it nothing, and the
 * project the person had open stays open.
 */
export function addBotToNewProject(
  data: DotsData,
  input: { projectId: string; name: string; dotId: string },
): DotsData {
  const added = editBotsProject(addBotsProject(data, input.projectId), input.projectId, {
    name: input.name,
  });
  return {
    ...assignProjectBot(added, input.projectId, input.dotId, true),
    selectedProjectId: data.selectedProjectId,
  };
}

/**
 * Creates a project holding the Bots picked for a group chat, named after them. Like any grouping it
 * gets no Space, so it grants nothing, and its Coordinator is made when its team chat is opened.
 */
export function addGroupProject(
  data: DotsData,
  input: { projectId: string; dotIds: readonly string[] },
): DotsData {
  const names = input.dotIds.map((id) => data.dots.find((dot) => dot.id === id)?.name.trim());
  const name = names.filter(Boolean).join(", ").slice(0, 160);
  const added = editBotsProject(
    addBotsProject(data, input.projectId),
    input.projectId,
    name ? { name } : {},
  );
  return {
    ...input.dotIds.reduce(
      (next, dotId) => assignProjectBot(next, input.projectId, dotId, true),
      added,
    ),
    selectedProjectId: data.selectedProjectId,
  };
}
