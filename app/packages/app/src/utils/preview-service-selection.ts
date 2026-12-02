import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

/**
 * The workspace's preview service. `preferredName` is the script this device saved
 * as the project's default; it wins whenever the workspace still has that service,
 * so a renamed or newly added service no longer steals a preview the person chose.
 * A default that no longer exists falls through to the conventional names below.
 */
export function selectPreviewService(
  scripts: readonly WorkspaceScriptPayload[],
  preferredName?: string,
) {
  const services = scripts.filter((script) => script.type === "service");
  if (preferredName) {
    const preferred = services.find((script) => script.scriptName === preferredName);
    if (preferred) return preferred;
  }
  for (const name of ["preview", "mobile", "frontend", "web", "dev"]) {
    const match = services.find((script) => script.scriptName === name);
    if (match) return match;
  }
  return services.length === 1 ? services[0] : undefined;
}

/** The workspace's app services, in the order the start screen lists them. */
export function listPreviewServices(scripts: readonly WorkspaceScriptPayload[]) {
  return scripts.filter((script) => script.type === "service");
}
