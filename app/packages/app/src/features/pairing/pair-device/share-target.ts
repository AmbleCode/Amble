export interface ShareAppTarget {
  workspaceId: string;
  scriptName: string;
  title: string;
  available?: boolean;
  publishedBuild?: true;
  buildDownloads?: true;
  buildVersion?: { appId: string; releaseId?: string; createdAt?: string };
}

/**
 * Whether a workspace has anything sharing could offer. The host offers every service it reports
 * that is an app (`viewerScriptChoices`), so this reads the same records and never guesses from
 * names. No records yet means no app yet.
 */
export function hasShareableService(
  scripts: readonly { type?: "script" | "service"; previewApp?: false }[] | undefined,
): boolean {
  // `previewApp: false` is sent by hosts that know a service is not an app (a backend); older
  // hosts omit it, so absence keeps the earlier behaviour.
  return (
    scripts?.some((script) => script.type === "service" && script.previewApp !== false) === true
  );
}

/**
 * Pick the prepared app to share for the workspace the user is looking at.
 *
 * The host advertises prepared previews keyed by workspace and script. Identity here is the
 * workspace id only: a title is a display label, not an admitted identity, so matching by project
 * name could hand a coincidentally named project's app to the wrong workspace. A workspace with no
 * exact match, or with more than one prepared target, is ambiguous and resolves to none so the
 * caller fails closed to the existing management flow.
 */
export function resolveWorkspaceShareTarget(
  targets: readonly ShareAppTarget[],
  input: { workspaceId: string; scriptName?: string },
): ShareAppTarget | null {
  const workspaceId = input.workspaceId.trim();
  if (!workspaceId) {
    return null;
  }
  const matches = targets.filter(
    (target) =>
      target.workspaceId === workspaceId &&
      (input.scriptName === undefined || target.scriptName === input.scriptName),
  );
  return matches.length === 1 ? matches[0] : null;
}
