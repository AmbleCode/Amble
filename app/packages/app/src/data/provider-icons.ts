// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { createStore } from "zustand/vanilla";

export type ProviderIconMetadata = Pick<
  ProviderSnapshotEntry,
  "provider" | "iconSvg" | "directKeySource" | "cliAccountSource"
>;
export const providerSnapshotIcons = createStore<
  ReadonlyMap<string, ReadonlyMap<string, ProviderIconMetadata>>
>(() => new Map());

export function replaceProviderSnapshotIcons(
  serverId: string,
  entries: readonly ProviderIconMetadata[],
): void {
  const icons = new Map<string, ProviderIconMetadata>();
  for (const entry of entries) {
    if (entry.iconSvg || entry.directKeySource || entry.cliAccountSource) {
      icons.set(entry.provider, {
        provider: entry.provider,
        iconSvg: entry.iconSvg,
        directKeySource: entry.directKeySource,
        cliAccountSource: entry.cliAccountSource,
      });
    }
  }
  // Every consumer subscribes to the host's whole map, so publishing an identical one
  // re-renders each icon in the app for nothing on every snapshot refresh.
  const existing = providerSnapshotIcons.getState().get(serverId);
  if (existing && sameIcons(existing, icons)) return;
  providerSnapshotIcons.setState((previous) => new Map(previous).set(serverId, icons), true);
}

function sameIcons(
  left: ReadonlyMap<string, ProviderIconMetadata>,
  right: ReadonlyMap<string, ProviderIconMetadata>,
): boolean {
  if (left.size !== right.size) return false;
  for (const [provider, a] of left) {
    const b = right.get(provider);
    if (
      !b ||
      a.iconSvg !== b.iconSvg ||
      a.directKeySource !== b.directKeySource ||
      a.cliAccountSource !== b.cliAccountSource
    )
      return false;
  }
  return true;
}
