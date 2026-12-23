// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Extracted by Amble from messages.ts; permission values and existing exports are unchanged.
import { z } from "zod";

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
export const DaemonPermissionSchema = z.enum(DAEMON_PERMISSIONS);
export type DaemonPermission = z.infer<typeof DaemonPermissionSchema>;

/**
 * The permissions a host grants a Full Access Owner device: every permission except
 * `app.share`, which stays a separate app-invitation permission (owners share through
 * `access.manage`). Kept beside the permission list so server admission, the CLI and the
 * app all list and import the same set.
 */
export const FULL_ACCESS_PERMISSIONS: readonly DaemonPermission[] = DAEMON_PERMISSIONS.filter(
  (permission) => permission !== "app.share",
);
