// The marker must be saved inside the synchronous sweep, before any session can be admitted.
// oxlint-disable-next-line paseo/no-sync-io
import { closeSync, fsyncSync, openSync, readdirSync, unlinkSync } from "node:fs";
import path from "node:path";
import type { PairingState, Principal } from "./schema.js";

/**
 * An account sign-out or switch whose device removal has not finished. Every account device
 * except `keepAccountId`'s is withheld until it does.
 */
export interface PendingAccountSweep {
  keepAccountId: string | null;
}

/**
 * The marker is an empty file whose name carries the account to keep. It needs no data block,
 * so it can still be created when the disk is too full to write the pairing database.
 */
const MARKER = "account-sweep-pending";
const KEEP = new RegExp(`^${MARKER}\\.([A-Fa-f0-9-]{36})$`);

function markers(home: string): string[] {
  try {
    return readdirSync(home).filter((name) => name === MARKER || KEEP.test(name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export function readAccountSweep(home: string): PendingAccountSweep | null {
  const found = markers(home);
  if (!found.length) return null;
  // Two markers disagree about who stays, so no account device does.
  return { keepAccountId: found.length === 1 ? (KEEP.exec(found[0])?.[1] ?? null) : null };
}

export function writeAccountSweep(home: string, keepAccountId: string | null): void {
  const name = keepAccountId ? `${MARKER}.${keepAccountId}` : MARKER;
  try {
    const file = openSync(path.join(home, name), "wx", 0o600);
    try {
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  for (const other of markers(home)) if (other !== name) unlinkSync(path.join(home, other));
}

export function clearAccountSweep(home: string): void {
  for (const name of markers(home)) unlinkSync(path.join(home, name));
}

/** Whether a sweep that keeps `keepAccountId` removes this device. Hand-paired devices stay. */
export function isSwept(principal: Principal, keepAccountId: string | null): boolean {
  return !!principal.accountId && principal.accountId !== keepAccountId;
}

/** The pairing state as admission sees it: a swept device reads as already revoked. */
export function withholdSwept(state: PairingState, sweep: PendingAccountSweep | null) {
  if (!sweep) return state;
  return {
    ...state,
    owners: state.owners.map((owner) =>
      isSwept(owner, sweep.keepAccountId) ? { ...owner, revoked: true, wakeOnLan: false } : owner,
    ),
  };
}
