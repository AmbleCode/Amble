// The permission names, apart from their schemas: the client reads them while connecting, and a
// CLI command must start without loading zod (packages/cli startup-boundary test).
export const DAEMON_PERMISSIONS = [
  "daemon.read",
  "daemon.manage",
  "tunnel.manage",
  "access.manage",
  // App invitations are distinct from changing device/project grants.
  "app.share",
  "workspace.read",
  "workspace.write",
  "workspace.manage",
  // Desktop-only viewer sessions receive this permission alone; it never
  // implies project, source, terminal, agent, or daemon configuration access.
  "desktop.use",
  "automation.manage",
  "hub.execute",
  // COMPAT(publishManage): added in Amble v0.1.x staging; additive permission, same
  // pattern as earlier additions. A daemon advertises it in `server_info.permissions`,
  // so a client predating this member must tolerate an unknown permission string.
  // Remove this annotation once the supported client floor includes it.
  "publish.manage",
  // COMPAT(peerManage): added in Amble v0.1.x staging; gates the peer audit/consent
  // control-plane operations. Same additive-permission caveat as publishManage.
  "peer.manage",
  // COMPAT(deployManage): added in Amble v2/deploy staging; gates self-hosted
  // deployment connect/deploy operations. Publishing a project can expose it
  // publicly, so it is a separate grant and never rides along with preview or
  // agent permissions. A daemon advertises it in `server_info.permissions`, so a
  // client predating this member must tolerate an unknown permission string.
  // Remove this annotation once the supported client floor includes it.
  "deploy.manage",
  // COMPAT(deployAdmin): added in Amble v2/deploy staging; gates connecting a
  // self-hosted deployment target and every administrative mutation on it
  // (services, databases, volumes, servers, registries, certificates, schedules,
  // Traefik configuration, users). It is reserved for the host owner's session or
  // a shared account instance and never rides along with deploy.manage. A daemon
  // advertises it in `server_info.permissions`, so a client predating this member
  // must tolerate an unknown permission string. Remove this annotation once the
  // supported client floor includes it.
  "deploy.admin",
  // COMPAT(permissionsManage): added in Amble v0.2.7 staging; gates changing a
  // paired device's permissions. A daemon advertises it in
  // `server_info.permissions`, so a client predating this member must tolerate an
  // unknown permission string. Remove this annotation once the supported client
  // floor includes it.
  "permissions.manage",
  // COMPAT(desktopControl): added in Amble v0.2.8 staging. `desktop.use` now means viewing a
  // computer's screen only; clicking, typing and scrolling need this separate grant. A daemon
  // advertises it in `server_info.permissions`, so a client predating this member must tolerate
  // an unknown permission string. Remove this annotation once the supported client floor
  // includes it.
  "desktop.control",
] as const;

export const KNOWN_PERMISSIONS = new Set<string>(DAEMON_PERMISSIONS);

/** Messages whose `permissions` lists are daemon permissions. */
const PERMISSION_LIST_MESSAGES =
  /^(status|paired\.devices|daemon\.clients|hosts?|mcp_server|hub)\b/;
const PERMISSION_NAME = /^[a-z]+\.[a-z]+$/;

function dropUnknown(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(dropUnknown);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      (key === "permissions" || key === "defaultPermissions") && Array.isArray(item)
        ? item
            .map(dropUnknown)
            .filter(
              (name) =>
                typeof name !== "string" ||
                KNOWN_PERMISSIONS.has(name) ||
                !PERMISSION_NAME.test(name),
            )
        : dropUnknown(item),
    ]),
  );
}

/**
 * Drops permission names a newer computer sent before the message is validated, so one new name
 * cannot make this client discard `server_info` or a device list. WebSocket message schemas stay
 * pure (docs/protocol-validation.md), so this runs on the received JSON.
 */
export function withoutUnknownPermissions(envelope: unknown): unknown {
  const message = (envelope as { message?: { type?: unknown } } | null)?.message;
  if (typeof message?.type !== "string" || !PERMISSION_LIST_MESSAGES.test(message.type))
    return envelope;
  return { ...(envelope as object), message: dropUnknown(message) };
}
