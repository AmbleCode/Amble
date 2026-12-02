import type { AutoOpenTarget } from "../use-auto-open";

const activeByPanel = new Map<string, AutoOpenTarget>();

function panelKey(serverId: string, panelInstanceId: string): string {
  return `${serverId}:${panelInstanceId}`;
}

/** Local renderer state for moving an active desktop tab between windows. */
export function getRemoteDesktopHandoff(
  serverId: string,
  panelInstanceId: string,
): AutoOpenTarget | undefined {
  return activeByPanel.get(panelKey(serverId, panelInstanceId));
}

export function setRemoteDesktopHandoff(
  serverId: string,
  panelInstanceId: string,
  target: AutoOpenTarget | null,
): void {
  const key = panelKey(serverId, panelInstanceId);
  if (target) activeByPanel.set(key, target);
  else activeByPanel.delete(key);
}
