/** Why Add project was opened. "new-app" starts on the tab that creates a new folder. */
export type AddProjectIntent = "new-app";

/**
 * Intent only selects a tab. Folder approval and creation remain explicit host operations. A host
 * that cannot create a folder opens on the usual first tab; with no host yet, the intent is kept.
 */
export function initialAddProjectTab(
  intent: AddProjectIntent | undefined,
  host: { canAddProject: boolean; canCreateDirectory: boolean } | undefined,
): "existing" | "new-folder" {
  if (intent !== "new-app") return "existing";
  if (host && !(host.canAddProject && host.canCreateDirectory)) return "existing";
  return "new-folder";
}
