import type { StreamGrant } from "@getpaseo/protocol/remote-desktop";

/**
 * Explicit per-app stream grants. The pairing/principal system (PreviewAccess
 * over PairingSnapshot) decides WHO a device is; this table decides WHICH
 * opaque source that device may use, and whether it may also control.
 *
 * Isolation rules enforced here:
 * - Sources are opaque ids. Grants equality-match `sourceId` only; there is
 *   no whole-desktop fallback and no prefix/wildcard matching.
 * - View never implies control. A `view` grant cannot open, join, or inject
 *   into a `control` session; control requires its own explicit grant.
 * - Grants are revocable per device (`revokeDevice`) and per source
 *   (`revokeSource`). Revocation also ends live leases via the session store.
 */

export interface StreamGrantEntry {
  deviceId: string;
  sourceId: string;
  grant: StreamGrant;
}

function key(deviceId: string, sourceId: string): string {
  return `${deviceId}\0${sourceId}`;
}

export class StreamGrants {
  private readonly grants = new Map<string, StreamGrant>();
  private appOnlyDeviceIds = new Set<string>();

  /** Replace only grants owned by app-only sharing, leaving owner/developer grants intact. */
  replaceAppOnlyGrants(entries: readonly StreamGrantEntry[]): void {
    const nextDeviceIds = new Set(entries.map((entry) => entry.deviceId));
    for (const deviceId of new Set([...this.appOnlyDeviceIds, ...nextDeviceIds]))
      this.revokeDevice(deviceId);
    for (const entry of entries) this.grant(entry.deviceId, entry.sourceId, entry.grant);
    this.appOnlyDeviceIds = nextDeviceIds;
  }

  grant(deviceId: string, sourceId: string, grant: StreamGrant): void {
    if (!deviceId || !sourceId) throw new Error("STREAM_SIBLING_DENIED");
    this.grants.set(key(deviceId, sourceId), grant);
  }

  allows(deviceId: string, sourceId: string, grant: StreamGrant): boolean {
    const granted = this.grants.get(key(deviceId, sourceId));
    if (granted === undefined) return false;
    if (grant === "view") return true;
    return granted === "control";
  }

  revoke(deviceId: string, sourceId: string): void {
    this.grants.delete(key(deviceId, sourceId));
  }

  revokeDevice(deviceId: string): void {
    for (const grantKey of this.grants.keys())
      if (grantKey.startsWith(`${deviceId}\0`)) this.grants.delete(grantKey);
  }

  revokeSource(sourceId: string): void {
    for (const grantKey of this.grants.keys())
      if (grantKey.endsWith(`\0${sourceId}`)) this.grants.delete(grantKey);
  }

  /** Every device this table currently holds a grant for, in insertion order. */
  deviceIds(): string[] {
    const ids = new Set<string>();
    for (const grantKey of this.grants.keys()) ids.add(grantKey.slice(0, grantKey.indexOf("\0")));
    return [...ids];
  }

  list(deviceId: string): StreamGrantEntry[] {
    const result: StreamGrantEntry[] = [];
    for (const [grantKey, grant] of this.grants) {
      const separator = grantKey.indexOf("\0");
      if (grantKey.slice(0, separator) === deviceId)
        result.push({ deviceId, sourceId: grantKey.slice(separator + 1), grant });
    }
    return result;
  }
}

/**
 * Rebuild the app-only stream grants from the live preview device records.
 *
 * An app-only share carries an explicit `streamScope` when the owner chose a
 * source at share time. That scope is the only authority: a device without one
 * gets nothing, and a device whose scope names a source that is no longer
 * configured is dropped, so removing an app from Remote Desktop stops granting
 * it. Grants are derived rather than accumulated, so a daemon restart rebuilds
 * them and a revoked device — absent from the list — is never re-granted; the
 * revocation cascade still ends its live leases.
 *
 * App-only devices are never in the owner-principal list above, so this is the
 * only path by which a shared app becomes remotely viewable.
 */
export function syncAppOnlyStreamGrants(
  grants: StreamGrants,
  devices: readonly {
    id: string;
    revoked?: boolean;
    streamScope?: { sourceId: string; grant: "view" | "control" };
  }[],
  sourceIds: readonly string[],
): void {
  const configured = new Set(sourceIds);
  const live = new Map(
    devices.filter((device) => !device.revoked).map((device) => [device.id, device]),
  );
  const entries: StreamGrantEntry[] = [];
  for (const [deviceId, device] of live) {
    const scope = device.streamScope;
    if (scope && configured.has(scope.sourceId)) entries.push({ deviceId, ...scope });
  }
  // Remember this authority's previous devices so removal still revokes them,
  // without erasing the owner/developer grants rebuilt immediately before us.
  grants.replaceAppOnlyGrants(entries);
}

/**
 * Rebuild the paired-device `view` grants for the configured source set. Every
 * listed device may view every configured source, and a device's view grant on
 * a source that is no longer configured is dropped so a removed app stops being
 * granted.
 *
 * Paired owners explicitly identified by the owner admission receive control;
 * all other paired principals receive view. App-only preview grants are never
 * in this owner-principal list. A revoked principal is absent from
 * `pairedDeviceIds`, so it is never re-granted; the revocation cascade removes
 * its grants and leases.
 */
export function syncPairedDeviceViewGrants(
  grants: StreamGrants,
  pairedDeviceIds: readonly string[],
  sourceIds: readonly string[],
  controllingOwnerIds: readonly string[] = [],
): void {
  const configured = new Set(sourceIds);
  const controllingOwners = new Set(controllingOwnerIds);
  for (const deviceId of pairedDeviceIds) {
    const existing = new Map(grants.list(deviceId).map((entry) => [entry.sourceId, entry.grant]));
    for (const sourceId of existing.keys())
      if (!configured.has(sourceId)) grants.revoke(deviceId, sourceId);
    for (const sourceId of sourceIds) {
      if (controllingOwners.has(deviceId)) grants.grant(deviceId, sourceId, "control");
      else grants.grant(deviceId, sourceId, "view");
    }
  }
}
