/**
 * Amble client route for one workspace: `/h/<serverId>/workspace/<workspaceId>`.
 * Mirrors app/src/utils/host-routes.ts (buildHostWorkspaceRoute): ids that are not
 * URL-safe travel as `b64_` + base64url. Studio's route sanitizer re-validates the result.
 */
export function buildWorkspaceRoute(serverId: string, workspaceId: string): string | undefined {
  const server = serverId.trim();
  const workspace = workspaceId.trim();
  if (!server || !workspace) return undefined;
  if (!/^[A-Za-z0-9_-]{1,256}$/u.test(server)) return undefined;
  const segment = /^[A-Za-z0-9._~-]+$/u.test(workspace)
    ? workspace
    : `b64_${Buffer.from(workspace, "utf8")
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "")}`;
  const route = `/h/${server}/workspace/${segment}`;
  return route.length <= 2048 ? route : undefined;
}
