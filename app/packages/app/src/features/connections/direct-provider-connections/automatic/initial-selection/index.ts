import type { ProviderSnapshotEntry } from "@amble/protocol/agent-types";
import { orderAutomaticKeys } from "@amble/protocol/agent-labels";
import {
  selectAutomaticKeys,
  type AutomaticKeySelection,
} from "@amble/protocol/automatic-key-selection";
import {
  activeConnectionSwitchingSource,
  connectionSwitchingSource,
} from "@amble/protocol/connection-switching";
import {
  distinctSwitchingProviders,
  providerSwitchingSource,
} from "@amble/protocol/provider-switching";

export interface AutomaticDraftSelection {
  enabled: boolean;
  order: readonly string[];
  selection?: AutomaticKeySelection | null;
  entries: readonly ProviderSnapshotEntry[];
}

/** Drafts start at the top of their own pool; existing agents retain their connection. */
export function resolveAutomaticDraftProvider(
  provider: string | null,
  automatic: AutomaticDraftSelection | undefined,
): string | null {
  if (!automatic?.enabled) return provider;
  const current = automatic.entries.find((entry) => entry.provider === provider);
  const source = activeConnectionSwitchingSource(current, automatic.selection);
  if (!source) return provider;
  const switchingSource = source.startsWith("connections:")
    ? connectionSwitchingSource
    : providerSwitchingSource;
  const candidates = automatic.entries
    .filter(
      (entry) =>
        entry.enabled &&
        !entry.notInstalled &&
        (entry.status === "ready" || entry.status === "loading") &&
        switchingSource(entry) === source,
    )
    .map((entry) => ({ id: entry.provider, cliAccountKey: entry.cliAccountKey }));
  const eligible = distinctSwitchingProviders(
    selectAutomaticKeys(
      orderAutomaticKeys(candidates, automatic.order),
      source,
      automatic.selection,
    ),
  );
  return eligible[0]?.id ?? null;
}
