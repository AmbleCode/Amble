// Who the person is to the host. Amble has one person, the Owner; what they may do on a host is the
// host's own answer (`server_info.permissions`), never decided here.
import { currentSeamHost } from "./host";

export interface Principal {
  /** May change Bots and their settings on this host (`daemon.manage`). */
  canManage: boolean;
  /** May change schedules on this host (`automation.manage`). */
  canAutomate: boolean;
  /** May start, message and archive conversations (`workspace.write`). */
  canWrite: boolean;
  /** Everything listed belongs to the person: Amble has no other people. */
  mine: true;
}

/** The person's standing on the bound host. With no host, or a host that names none, nothing. */
export function principal(): Principal {
  const permissions = currentSeamHost()?.client.getLastServerInfoMessage()?.permissions ?? [];
  return {
    canManage: permissions.includes("daemon.manage"),
    canAutomate: permissions.includes("automation.manage"),
    canWrite: permissions.includes("workspace.write"),
    mine: true,
  };
}

/** Whether the bound host advertises a feature. */
export function hostFeature(feature: string): boolean {
  const features = currentSeamHost()?.client.getLastServerInfoMessage()?.features as
    | Record<string, unknown>
    | undefined;
  return features?.[feature] === true;
}

/** The id shared screens use for the person asking. */
export const ME = "me";
/** Amble has no organizations: calls that name one get this, and it is never sent anywhere. */
export const ORGANIZATION_ID = "{organizationId}";
