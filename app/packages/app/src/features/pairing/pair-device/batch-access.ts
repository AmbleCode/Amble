import type { DevicePermissionGroupId } from "@getpaseo/protocol/remote-access";
import { permissionsForGroups } from "./permission-groups";

interface PairingFacts {
  self?: boolean;
  pairedBy?: string;
  pairedAt?: number;
  lastSeenAt?: number;
}
export type PairedEntry = PairingFacts &
  (
    | {
        kind: "owner";
        id: string;
        label: string;
        wakeOnLan?: boolean;
        permissions?: string[];
      }
    | { kind: "user"; id: string; label: string; app: string }
  );

export interface UserTarget {
  workspaceId: string;
  scriptName: string;
  title: string;
  publishedBuild?: true;
  buildDownloads?: true;
}

export const entryKey = (entry: PairedEntry) => `${entry.kind}:${entry.id}`;
export const targetKey = (target: UserTarget) => `${target.workspaceId}:${target.scriptName}`;

export function pairedLabel(entry: PairedEntry) {
  if (entry.kind === "owner") return `${entry.label} · Full Access`;
  return `${entry.label} · Viewer · ${entry.app}`;
}

export type AccessReplacement =
  | { kind: "owner"; groups?: DevicePermissionGroupId[] }
  | { kind: "user"; targets: UserTarget[] };
export type AccessInvite = (
  entry: PairedEntry,
  target?: UserTarget,
  options?: { permissions?: string[] },
) => Promise<string>;
export interface AccessResult {
  entry: PairedEntry;
  revoked: boolean;
  invitations: { title: string; link: string }[];
  failedInvitations: number;
}

/** Existing grant APIs remain the authority. Never retry an uncertain mutation. */
export async function applyAccessBatch({
  entries,
  replacement,
  revoke,
  invite,
  isCurrent,
  publish,
}: {
  entries: PairedEntry[];
  replacement: AccessReplacement | null;
  revoke: (entry: PairedEntry) => Promise<unknown>;
  invite?: AccessInvite;
  isCurrent: () => boolean;
  publish: (results: AccessResult[]) => void;
}) {
  if (replacement && !invite) return;
  const ownerPermissions =
    replacement?.kind === "owner" && replacement.groups?.length
      ? permissionsForGroups(replacement.groups)
      : undefined;
  const results: AccessResult[] = [];
  const update = () => {
    if (isCurrent())
      publish(results.map((result) => ({ ...result, invitations: [...result.invitations] })));
  };
  // Retire all selected grants before issuing any replacement authority.
  for (const entry of entries) {
    if (!isCurrent()) return;
    const result: AccessResult = { entry, revoked: false, invitations: [], failedInvitations: 0 };
    results.push(result);
    try {
      await revoke(entry);
      result.revoked = true;
    } catch {
      // An unknown outcome must never create a replacement grant.
    }
    update();
  }
  if (!replacement || !invite) return;
  const targets = replacement.kind === "user" ? replacement.targets : [undefined];
  for (const result of results) {
    if (!result.revoked) continue;
    for (const target of targets) {
      if (!isCurrent()) return;
      try {
        const link = ownerPermissions
          ? await invite(result.entry, target, { permissions: ownerPermissions })
          : await invite(result.entry, target);
        result.invitations.push({ title: target?.title ?? "Full Access", link });
      } catch {
        result.failedInvitations++;
      }
      update();
    }
  }
}
