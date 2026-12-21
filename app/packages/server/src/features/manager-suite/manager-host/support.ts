import type { ManagerSupport } from "@getpaseo/protocol/manager";
import type { ProviderSnapshotEntry } from "../../../server/agent/agent-sdk-types.js";

/** Metadata only: discovery never initializes a provider or changes saved choices. */
export function managerSupport(ports: {
  entries(): readonly ProviderSnapshotEntry[];
  unavailableReason(provider: string): string | undefined;
  /** Peer assembly is attached on this host; advertised separately from coordinator readiness. */
  remote?(): boolean;
}): ManagerSupport {
  const remoteSupported = ports.remote?.() === true;
  const supportedProviders: string[] = [];
  const reasons: string[] = [];
  for (const entry of ports.entries()) {
    if (!entry.enabled || entry.notInstalled || entry.remoteSourceServerId) continue;
    if (entry.status !== "ready") {
      reasons.push(
        `${entry.provider}: Refresh this provider in Agent software and resolve its setup or sign-in issue.`,
      );
      continue;
    }
    const reason = ports.unavailableReason(entry.provider);
    if (reason) reasons.push(`${entry.provider}: ${reason}`);
    else if (entry.models?.some((model) => model.isSelectable !== false))
      supportedProviders.push(entry.provider);
    else
      reasons.push(
        `${entry.provider}: Configure a selectable model in Agent software, then refresh this provider.`,
      );
  }
  if (!supportedProviders.length && !reasons.length)
    reasons.push(
      "Enable a configured agent provider in Agent software on this computer, then retry Manager.",
    );
  if (!remoteSupported)
    reasons.push("Cross-computer background coordination is unavailable on this host.");
  return {
    coordinatorSupported: supportedProviders.length > 0,
    backgroundSupported: supportedProviders.length > 0,
    remoteSupported,
    supportedProviders: supportedProviders.slice(0, 100),
    reasons: reasons.slice(0, 20).map((reason) => reason.slice(0, 1000)),
  };
}
