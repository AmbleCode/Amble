import type { HostSummary } from "@getpaseo/client";
import { isRemoteDesktopLinkId } from "@getpaseo/protocol/internal-link";
import type { CommandError } from "../../output/index.js";

/** A computer the daemon knows, reduced to what remote desktop needs. */
export interface RemoteDesktopComputer {
  computer: string;
  label: string;
  status: HostSummary["status"];
}

/** Hosts that report a server ID are the computers a remote desktop link can name. */
export function remoteDesktopComputers(hosts: readonly HostSummary[]): RemoteDesktopComputer[] {
  return hosts.flatMap((host) =>
    host.serverId
      ? [{ computer: host.serverId, label: host.label ?? host.serverId, status: host.status }]
      : [],
  );
}

function fail(code: string, message: string, details?: string): never {
  const error: CommandError = { code, message, ...(details ? { details } : {}) };
  throw error;
}

/**
 * Finds one computer by server ID, registration ID or exact label (case-insensitive). A label
 * shared by two computers is refused rather than guessed; the person picks by server ID.
 */
export function resolveRemoteDesktopComputer(
  hosts: readonly HostSummary[],
  query: string,
): RemoteDesktopComputer {
  const wanted = query.trim();
  if (!wanted)
    fail("MISSING_COMPUTER", "A computer is required.", 'See "amble remote-desktop list".');
  const known = remoteDesktopComputers(hosts);
  const byId = known.filter((entry) => entry.computer === wanted);
  const byRegistration = hosts
    .filter((host) => host.registrationId === wanted && host.serverId)
    .flatMap((host) => known.filter((entry) => entry.computer === host.serverId));
  const byLabel = known.filter((entry) => entry.label.toLowerCase() === wanted.toLowerCase());
  const matches = [byId, byRegistration, byLabel].find((group) => group.length > 0) ?? [];
  const unique = [...new Map(matches.map((entry) => [entry.computer, entry])).values()];
  if (unique.length === 0)
    fail(
      "COMPUTER_NOT_FOUND",
      `No saved computer matches "${wanted}".`,
      'See "amble remote-desktop list".',
    );
  if (unique.length > 1)
    fail(
      "COMPUTER_AMBIGUOUS",
      `More than one saved computer matches "${wanted}".`,
      `Use a server ID: ${unique.map((entry) => entry.computer).join(", ")}`,
    );
  const computer = unique[0]!;
  if (!isRemoteDesktopLinkId(computer.computer))
    fail("COMPUTER_ID_UNSUPPORTED", "This computer's ID cannot be used in a link.");
  return computer;
}

/** A screen is an opaque host ID; it must be plain so the link stays strictly valid. */
export function requireRemoteDesktopScreen(screen: string | undefined): string | undefined {
  if (screen === undefined) return undefined;
  const value = screen.trim();
  if (!isRemoteDesktopLinkId(value))
    fail(
      "INVALID_SCREEN",
      "The screen ID must be plain letters, numbers and . _ : ~ @ - (up to 200 characters).",
    );
  return value;
}
