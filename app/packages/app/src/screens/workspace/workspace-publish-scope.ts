interface PublishWorkspaceDirectory {
  scope: string;
  cwd: string;
}

/** Keep a valid checkout through a transient directory gap at a layout breakpoint. */
export function retainPublishWorkspaceDirectory(
  previous: PublishWorkspaceDirectory | null,
  input: { serverId: string; workspaceId: string; cwd: string | null },
): PublishWorkspaceDirectory {
  const scope = JSON.stringify([input.serverId, input.workspaceId]);
  const cwd = input.cwd?.trim() ?? "";
  if (!previous || previous.scope !== scope) return { scope, cwd };
  return cwd ? { scope, cwd } : previous;
}

export function canPublishWorkspace(available: boolean, directory: string): boolean {
  return available && directory.length > 0;
}
