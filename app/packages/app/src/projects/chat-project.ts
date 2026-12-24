import type { ProjectDescriptor } from "@/stores/session-store";

/** Display equivalence only; requests still use each placement's host-local ids. */
export const CHAT_PROJECT_VIEW_KEY = "amble:managed-chats";

export function isManagedChatProject(project: ProjectDescriptor): boolean {
  if (project.projectKind === "git") return false;
  const path = project.projectRootPath.replaceAll("\\", "/").replace(/\/+$/, "");
  return /\/chat-workspaces\/Chats$/i.test(path);
}
