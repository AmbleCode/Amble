import { canUseBotsSpace, type Dot, type DotChat, type DotsData, type BotsProject } from "../model";

/**
 * The line under a bot's name that describes its latest chat. A chat titled after its bot would
 * repeat the name above it, so that case says what the row opens instead.
 */
export function botChatLabel(
  chatTitle: string,
  botName: string,
  t: (key: string) => string,
): string {
  const title = chatTitle.trim();
  if (!title) return t("Untitled chat");
  return title.toLowerCase() === botName.toLowerCase() ? t("Open latest chat") : title;
}

/** One plain line saying what a bot is for, from the first non-empty line of its instructions. */
export function botRoleSummary(instructions: string, max = 80): string {
  for (const raw of instructions.split(/\r?\n/)) {
    const line = raw
      .replace(/^[\s>#*\-+`_~]+/, "")
      .replace(/^\d+[.)]\s+/, "")
      .replace(/[*_`~]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!line) continue;
    const chars = Array.from(line);
    return chars.length > max
      ? `${chars
          .slice(0, max - 1)
          .join("")
          .trimEnd()}…`
      : line;
  }
  return "";
}

/** Saved links and unsent drafts are not evidence of running or completed work. */
export function projectBotRows(data: DotsData, project: BotsProject) {
  return project.dotIds.flatMap((dotId) => {
    const dot = data.dots.find((entry) => entry.id === dotId);
    if (!dot) return [];
    const chats = data.chats.filter((chat) => chat.dotId === dotId);
    const latestChat = [...chats].sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
    let spaceState: "no-space" | "needs-access" | "default" | "available" = "no-space";
    if (project.spaceId) {
      if (!canUseBotsSpace(dot, project.spaceId)) spaceState = "needs-access";
      else if (dot.spaceId === project.spaceId) spaceState = "default";
      else spaceState = "available";
    }
    return [
      {
        dot,
        taskDraft: data.tasks[dotId] ?? "",
        latestChat,
        spaceState,
        role: botRoleSummary(dot.instructions),
      },
    ];
  });
}
export type ProjectBotRow = ReturnType<typeof projectBotRows>[number];

const COORDINATOR_PREFIX = "coordinator-";

/** A project's Coordinator is identified by id alone, so older clients read it as a plain bot. */
export function projectCoordinatorId(projectId: string): string {
  return `${COORDINATOR_PREFIX}${projectId}`.slice(0, 120);
}

/** The project a bot coordinates, if any. */
export function coordinatedProject(data: DotsData, dotId: string): BotsProject | null {
  return (
    (data.projects ?? []).find((project) => projectCoordinatorId(project.id) === dotId) ?? null
  );
}

/**
 * Bots a person manages directly. A project's Coordinator is reached through its project room, so
 * it gets no bot row of its own beside the project.
 */
export function standaloneBots(data: DotsData): Dot[] {
  return data.dots.filter((dot) => !coordinatedProject(data, dot.id));
}

/** Projects the bot is a saved member of. */
export function botProjects(data: DotsData, dotId: string): BotsProject[] {
  return (data.projects ?? []).filter((project) => project.dotIds.includes(dotId));
}

/**
 * A chat belongs to a project when its bot is that project's Coordinator, or when it includes a
 * page from that project's Space and the bot is a member. Chat links store no project id, so every
 * other chat is the bot's own ("self") chat.
 */
export function chatProject(data: DotsData, chat: DotChat): BotsProject | null {
  const coordinated = coordinatedProject(data, chat.dotId);
  if (coordinated) return coordinated;
  if (!chat.pageId) return null;
  const page = data.pages.find((entry) => entry.id === chat.pageId);
  if (!page) return null;
  return botProjects(data, chat.dotId).find((project) => project.spaceId === page.spaceId) ?? null;
}

export interface BotsProjectSummary {
  members: Dot[];
  memberCount: number;
  latestChat: DotChat | null;
  draft: string;
}

/** A group-chat preview uses saved membership and conversations, never inferred activity. */
export function projectSummary(data: DotsData, project: BotsProject): BotsProjectSummary {
  const members = project.dotIds.flatMap((dotId) => {
    const dot = data.dots.find((entry) => entry.id === dotId);
    return dot ? [dot] : [];
  });
  const memberIds = new Set(members.map((dot) => dot.id));
  let latestChat: DotChat | null = null;
  for (const chat of data.chats) {
    if (!memberIds.has(chat.dotId)) continue;
    if (!latestChat || chat.createdAt > latestChat.createdAt) latestChat = chat;
  }
  const draft = members.map((dot) => data.tasks[dot.id]?.trim() ?? "").find(Boolean) ?? "";
  return { members, memberCount: members.length, latestChat, draft };
}
