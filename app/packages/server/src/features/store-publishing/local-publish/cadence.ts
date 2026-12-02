import type { StoredState } from "./types.js";

export interface DueApp {
  workspaceId: string;
  appId: string;
  at: number;
}
export function dueApps(state: StoredState): DueApp[] {
  const due: DueApp[] = [];
  for (const [workspaceId, workspace] of Object.entries(state.workspaces)) {
    for (const [appId, app] of Object.entries(workspace.apps)) {
      if (app.automaticBuildsPaused || app.config.cadence.kind !== "interval" || !app.nextBuildAt)
        continue;
      const at = Date.parse(app.nextBuildAt);
      if (Number.isFinite(at)) due.push({ workspaceId, appId, at });
    }
  }
  return due.sort(
    (a, b) =>
      a.at - b.at || a.workspaceId.localeCompare(b.workspaceId) || a.appId.localeCompare(b.appId),
  );
}
