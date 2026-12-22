import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { effectivePickerMode, providersForMode, routingEntry, type ModelPickerMode } from "./mode";

export const MODEL_PICKER_MODE_ROW_HEIGHT = 48;

/** Remembered on this device. */
const useModeStore = create<{ saved: ModelPickerMode; save(mode: ModelPickerMode): void }>()(
  persist((set) => ({ saved: "all", save: (saved) => set({ saved }) }), {
    name: "amble-model-picker-mode",
    storage: createJSONStorage(() => AsyncStorage),
  }),
);

/**
 * The Auto / Simplified / All switch and the providers it leaves. Picking Auto moves the chat to
 * Amble Routing. No switch is shown when there is only one thing to choose from.
 */
export function useModelPickerMode(input: {
  providers: ProviderSelectorProvider[];
  selectedProvider: string;
  onSelect(provider: string, modelId: string): void;
}) {
  const { providers, selectedProvider, onSelect } = input;
  const { t } = useTranslation();
  const saved = useModeStore((state) => state.saved);
  const save = useModeStore((state) => state.save);
  const routing = routingEntry(providers);
  const mode = effectivePickerMode({ saved, selectedProvider, canAuto: Boolean(routing) });
  const shown = useMemo(
    () => providersForMode(providers, mode, selectedProvider),
    [providers, mode, selectedProvider],
  );
  const change = useCallback(
    (next: ModelPickerMode) => {
      save(next);
      if (next !== "auto" || selectedProvider === LYRE_ROUTING_PROVIDER_ID) return;
      if (routing?.modelSelection.kind !== "models") return;
      const row =
        routing.modelSelection.rows.find((entry) => entry.isDefault) ??
        routing.modelSelection.rows[0];
      if (row) onSelect(row.provider, row.modelId);
    },
    [onSelect, routing, save, selectedProvider],
  );
  const options = useMemo(
    () => [
      ...(routing ? [{ value: "auto" as const, label: t("modelSelector.modeAuto") }] : []),
      { value: "simplified" as const, label: t("modelSelector.modeSimplified") },
      { value: "all" as const, label: t("modelSelector.modeAll") },
    ],
    [routing, t],
  );
  const row =
    providers.length > 1 ? (
      <View style={styles.row} testID="model-picker-mode">
        <SegmentedControl options={options} value={mode} onValueChange={change} size="sm" fill />
      </View>
    ) : null;
  return { mode, providers: shown, row };
}

const styles = StyleSheet.create((theme) => ({
  row: {
    height: MODEL_PICKER_MODE_ROW_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
  },
}));
