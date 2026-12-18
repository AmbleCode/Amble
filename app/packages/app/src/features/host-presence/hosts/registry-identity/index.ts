// A computer is its server id, so the saved list holds each one once. A second entry for the same
// id makes every list built from the saved computers show that computer's workspaces twice, and
// the badge takes the name of whichever entry comes last.

import { defaultHostAppearance } from "@/hosts/appearance";
import {
  pinRelayProtectedSecurityInProfiles,
  type HostConnection,
  type HostProfile,
} from "@/types/host-connection";

/** Whether a saved label is a name, rather than the server id standing in until one is known. */
function isNamed(host: HostProfile): boolean {
  const label = host.label.trim();
  return label.length > 0 && label !== host.serverId;
}

function isCustomized(host: HostProfile): boolean {
  const { color, icon, badgeDisplay } = host.appearance ?? defaultHostAppearance();
  return color !== "none" || icon !== undefined || badgeDisplay !== null;
}

/** Folds the other entries of one computer into `primary`, whose choices win. */
function foldProfiles(primary: HostProfile, others: readonly HostProfile[]): HostProfile {
  const all = [primary, ...others];
  const connections = new Map<string, HostConnection>();
  for (const connection of all.flatMap((host) => host.connections)) {
    if (!connections.has(connection.id)) connections.set(connection.id, connection);
  }
  const hostname = all.find((host) => host.hostname)?.hostname;
  const platform = all.find((host) => host.platform)?.platform;
  // A saved password belongs to that entry's direct route; it comes along only with that route.
  const kept = new Set(connections.values());
  const password = all.find(
    (host) =>
      host.password &&
      (host === primary ||
        host.connections.some(
          (connection) => connection.type === "directTcp" && kept.has(connection),
        )),
  )?.password;
  const merged: HostProfile = {
    ...primary,
    label: (all.find(isNamed) ?? primary).label,
    appearance: (all.find(isCustomized) ?? primary).appearance,
    ...(hostname ? { hostname } : {}),
    ...(platform ? { platform } : {}),
    ...(password ? { password } : {}),
    connections: [...connections.values()],
    createdAt: all.map((host) => host.createdAt).sort()[0] ?? primary.createdAt,
    updatedAt:
      all
        .map((host) => host.updatedAt)
        .sort()
        .at(-1) ?? primary.updatedAt,
  };
  // A relay security pin belongs to the daemon key, so it covers every route to that key.
  return [...connections.values()].reduce((profile, connection) => {
    if (connection.type !== "relay" || connection.minimumSecurityMode !== "protected") {
      return profile;
    }
    const [pinned] = pinRelayProtectedSecurityInProfiles({
      profiles: [profile],
      serverId: profile.serverId,
      daemonPublicKeyB64: connection.daemonPublicKeyB64,
      now: profile.updatedAt,
    });
    return pinned ?? profile;
  }, merged);
}

/** One connection per id: a second route with the same id would shadow the first. */
function oneConnectionPerId(profile: HostProfile): HostProfile {
  const ids = new Set(profile.connections.map((connection) => connection.id));
  if (ids.size === profile.connections.length) return profile;
  const connections = profile.connections.filter((connection) => ids.delete(connection.id));
  const preferredConnectionId = connections.some(
    (connection) => connection.id === profile.preferredConnectionId,
  )
    ? profile.preferredConnectionId
    : (connections[0]?.id ?? null);
  return { ...profile, connections, preferredConnectionId };
}

function hasOwnRoute(host: HostProfile): boolean {
  return host.connections.some((connection) => connection.type !== "routed");
}

/**
 * A device reaches a computer only through its own pairing, never through another computer.
 * Removes the routes through another computer that earlier versions saved, and a computer that
 * had no other way in. Returns the same array when there are none.
 */
export function withoutRoutesThroughOtherComputers(profiles: HostProfile[]): HostProfile[] {
  const throughAnother = (connection: HostConnection) => connection.type === "routed";
  if (!profiles.some((host) => host.connections.some(throughAnother))) return profiles;
  return profiles.flatMap((host) => {
    const connections = host.connections.filter((connection) => !throughAnother(connection));
    if (connections.length === host.connections.length) return [host];
    if (connections.length === 0) return [];
    const kept = connections.some((connection) => connection.id === host.preferredConnectionId);
    return [
      { ...host, connections, preferredConnectionId: kept ? host.preferredConnectionId : null },
    ];
  });
}

/**
 * Repairs a saved list that holds a computer more than once, or one computer's route more than
 * once. Among a computer's entries, the most recently paired one with a route of its own leads: a
 * later pairing replaced the earlier credential and its relay key, and an entry reachable only through another computer is a
 * discovery placeholder. Returns the same array when nothing needs repair.
 */
export function oneProfilePerComputer(profiles: HostProfile[]): HostProfile[] {
  const byServerId = new Map<string, HostProfile[]>();
  for (const profile of profiles) {
    const entries = byServerId.get(profile.serverId);
    if (entries) entries.push(profile);
    else byServerId.set(profile.serverId, [profile]);
  }
  let changed = byServerId.size !== profiles.length;
  const repaired = [...byServerId.values()].map((entries) => {
    const candidates = entries.filter(hasOwnRoute);
    // Pairing sets createdAt; repairs and metadata change updatedAt on older entries too.
    const primary = (candidates.length > 0 ? candidates : entries).reduce((latest, host) =>
      host.createdAt > latest.createdAt ? host : latest,
    );
    const merged =
      entries.length === 1
        ? primary
        : foldProfiles(
            primary,
            entries.filter((host) => host !== primary),
          );
    const single = oneConnectionPerId(merged);
    if (single !== merged) changed = true;
    return single;
  });
  return changed ? repaired : profiles;
}

/**
 * Saves a newly paired computer. An entry for it saved meanwhile gives the paired one its name; its
 * routes do not move over: pairing replaces the previous authority.
 */
export function addPairedProfile(
  profiles: readonly HostProfile[],
  paired: HostProfile,
): { profiles: HostProfile[]; profile: HostProfile } {
  const listed = profiles.filter((host) => host.serverId === paired.serverId);
  if (listed.length === 0) return { profiles: [...profiles, paired], profile: paired };
  const profile = foldProfiles(
    paired,
    listed.map((host) => ({ ...host, password: undefined, connections: [] })),
  );
  const next = profiles.flatMap((host) => {
    if (host.serverId !== paired.serverId) return [host];
    return host === listed[0] ? [profile] : [];
  });
  return { profiles: next, profile };
}
