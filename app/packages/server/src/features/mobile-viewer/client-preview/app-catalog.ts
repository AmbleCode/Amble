interface AppCandidate {
  projectId: string;
  workspaceId: string;
  kind: string;
  title: string;
  scripts: readonly { type: string; scriptName: string }[];
}

/** Sharing choices are all configured service scripts, within the chosen workspace. */
export function viewerScriptChoices(candidates: readonly AppCandidate[]) {
  return candidates.flatMap((candidate) =>
    candidate.scripts
      .filter((script) => script.type === "service")
      .map((script) => ({
        workspaceId: candidate.workspaceId,
        scriptName: script.scriptName,
        title: script.scriptName,
      })),
  );
}

/** One launchable app per project, matching the Apps launcher's checkout preference. */
export function selectViewerApps(
  candidates: readonly AppCandidate[],
  published: readonly { workspaceId: string; scriptName: string; title: string }[] = [],
) {
  const apps = new Map<string, { candidate: AppCandidate; scriptName: string }>();
  for (const candidate of candidates) {
    const services = candidate.scripts.filter((script) => script.type === "service");
    const preferred = ["preview", "mobile", "frontend", "web", "dev"]
      .map((name) => services.find((script) => script.scriptName === name))
      .find(Boolean);
    const service = preferred ?? (services.length === 1 ? services[0] : undefined);
    if (!service) continue;
    const current = apps.get(candidate.projectId);
    if (
      !current ||
      (current.candidate.kind !== "local_checkout" && candidate.kind === "local_checkout")
    ) {
      apps.set(candidate.projectId, { candidate, scriptName: service.scriptName });
    }
  }
  const result = [...apps.values()].map(({ candidate, scriptName }) => ({
    workspaceId: candidate.workspaceId,
    scriptName,
    title: candidate.title,
  }));
  const identities = new Set(
    result.map((app) => JSON.stringify([app.workspaceId, app.scriptName])),
  );
  for (const app of published) {
    const identity = JSON.stringify([app.workspaceId, app.scriptName]);
    if (identities.has(identity)) continue;
    identities.add(identity);
    result.push({ ...app, title: `${app.title} · Build` });
  }
  return result;
}
