// The project Share was opened from, handed to the Devices page once. In memory only.
let shared: { serverId: string; projectId: string } | null = null;

export function setSharedProject(serverId: string, projectId: string | null): void {
  shared = projectId ? { serverId, projectId } : null;
}

export function sharedProject(serverId: string): string | null {
  return shared?.serverId === serverId ? shared.projectId : null;
}
