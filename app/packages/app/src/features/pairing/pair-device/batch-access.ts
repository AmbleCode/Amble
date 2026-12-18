import type { TFunction } from "i18next";
interface PairingFacts {
  self?: boolean;
  pairedBy?: string;
  pairedAt?: number;
  lastSeenAt?: number;
}
export type PairedEntry = PairingFacts &
  // `toggles` marks a limited device (ADR-0426); without it an owner entry has Full Access.
  (
    | {
        kind: "owner";
        id: string;
        label: string;
        wakeOnLan?: boolean;
        toggles?: string[];
        /** What the computer says this device holds, when it says. */
        permissions?: readonly string[];
        /** Whether its agents may use the owner's connected accounts, when the computer says. */
        connectedAccounts?: boolean;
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

export function pairedLabel(entry: PairedEntry, t: TFunction) {
  if (entry.kind === "user")
    return `${entry.label} · ${t("deviceList.sheet.viewer")} · ${entry.app}`;
  return `${entry.label} · ${t(entry.toggles ? "deviceList.limited" : "deviceList.sheet.fullAccess")}`;
}

export type AccessReplacement = { kind: "owner" } | { kind: "user"; targets: UserTarget[] };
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
  ownerTitle = "Full Access",
}: {
  entries: PairedEntry[];
  replacement: AccessReplacement | null;
  revoke: (entry: PairedEntry) => Promise<unknown>;
  invite?: (entry: PairedEntry, target?: UserTarget) => Promise<string>;
  isCurrent: () => boolean;
  publish: (results: AccessResult[]) => void;
  /** What a Full Access invitation is called in the results. */
  ownerTitle?: string;
}) {
  if (replacement && !invite) return;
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
        const link = await invite(result.entry, target);
        result.invitations.push({ title: target?.title ?? ownerTitle, link });
      } catch {
        result.failedInvitations++;
      }
      update();
    }
  }
}
