import { useCallback } from "react";
import { orderAutomaticKeys } from "@getpaseo/protocol/agent-labels";
import {
  selectAutomaticKeys,
  type AutomaticKeySelection,
} from "@getpaseo/protocol/automatic-key-selection";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { modelSwitchingSource } from "./connections";
import { automaticKeySource } from "./models";

/**
 * What picking a model does to a chat's connections. Every picker surface goes through this: a
 * pick on an automatic entry turns switching on and resolves to a real connection, and an explicit
 * connection pick turns it off before the model is selected.
 */
export function useConnectionModelSelect({
  providers,
  autoKeyFailover,
  keyOrder,
  keySelection,
  keyOrderScope,
  selectedProvider,
  onAutoKeyFailoverChange,
  onKeySelectionChange,
  onSelect,
}: {
  /** The picker's providers, automatic entries included. */
  providers: ProviderSelectorProvider[];
  autoKeyFailover: boolean;
  keyOrder: string[];
  keySelection?: AutomaticKeySelection | null;
  keyOrderScope?: "conversation" | "device";
  selectedProvider: string;
  onAutoKeyFailoverChange?: (enabled: boolean) => void | Promise<void>;
  onKeySelectionChange?: (source: string, ids: string[]) => void | Promise<void>;
  onSelect: (provider: string, modelId: string) => void;
}): (provider: string, modelId: string) => Promise<void> {
  return useCallback(
    async (provider: string, modelId: string) => {
      try {
        const source = automaticKeySource(provider);
        if (source) {
          const eligible = selectAutomaticKeys(
            orderAutomaticKeys(
              providers.filter((entry) => modelSwitchingSource(entry) === source),
              keyOrder,
            ),
            source,
            keySelection,
          );
          const first = eligible[0];
          if (!first || !onAutoKeyFailoverChange) return;
          if (source.startsWith("connections:")) {
            if (!onKeySelectionChange) return;
            await onKeySelectionChange(
              source,
              eligible.map((entry) => entry.id),
            );
          }
          await onAutoKeyFailoverChange(true);
          const current =
            keyOrderScope === "conversation"
              ? eligible.find(
                  (entry) =>
                    entry.id === selectedProvider && modelSwitchingSource(entry) === source,
                )
              : undefined;
          onSelect(current?.id ?? first.id, modelId);
        } else {
          const connection = providers.find((entry) => entry.id === provider);
          const connectionSource = modelSwitchingSource(connection);
          if (connectionSource?.startsWith("connections:") && onKeySelectionChange) {
            const eligible = selectAutomaticKeys(
              providers.filter((entry) => modelSwitchingSource(entry) === connectionSource),
              connectionSource,
              keySelection,
            );
            await onKeySelectionChange(
              connectionSource,
              eligible.map((entry) => entry.id),
            );
          }
          if (
            onAutoKeyFailoverChange &&
            autoKeyFailover &&
            (keyOrderScope !== "conversation" ||
              modelSwitchingSource(providers.find((entry) => entry.id === selectedProvider)))
          ) {
            await onAutoKeyFailoverChange(false);
          }
          onSelect(provider, modelId);
        }
      } catch {
        /* The owning agent control reports rejected config changes. */
      }
    },
    [
      providers,
      keyOrder,
      keySelection,
      onKeySelectionChange,
      onAutoKeyFailoverChange,
      keyOrderScope,
      selectedProvider,
      onSelect,
      autoKeyFailover,
    ],
  );
}
