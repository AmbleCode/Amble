import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { formatThinkingOptionLabel } from "@/agent-controls/labels";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { Button } from "@/components/ui/button";
import {
  SelectField,
  type SelectFieldDisplay,
  type SelectFieldOption,
} from "@/components/ui/select-field";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";

export interface ModelChoiceValue {
  provider: string;
  model: string;
  /** Null is the model's own default effort. */
  thinkingOptionId: string | null;
}

interface ModelChoiceProps {
  serverId: string;
  value: ModelChoiceValue | null;
  onChange(value: ModelChoiceValue): void;
  /** What the button says while nothing is chosen. */
  placeholder: string;
  /**
   * The models a feature can use, by provider. Providers that are not listed stay in the picker
   * and say why. Absent means every provider the host offers.
   */
  usable?: { models: ReadonlyMap<string, ReadonlySet<string>>; reason: string };
  showEffort?: boolean;
  defaultOpen?: boolean;
}

type SelectableProvider = ReturnType<typeof buildSelectableProviderSelectorProviders>[number];

/** Keeps only the models the feature can use, or says why a provider has none. */
function restrictToUsable(
  provider: SelectableProvider,
  usable: NonNullable<ModelChoiceProps["usable"]>,
): SelectableProvider {
  const models = usable.models.get(provider.id);
  if (!models) {
    return { ...provider, modelSelection: { kind: "error", message: usable.reason } };
  }
  const selection = provider.modelSelection;
  if (selection.kind !== "models") return provider;
  const rows = selection.rows.filter((row) => models.has(row.modelId));
  return { ...provider, modelSelection: { kind: "models", rows } };
}

/** Amble's model picker with its effort list, for a choice saved outside a chat. */
export function ModelChoice({
  serverId,
  value,
  onChange,
  placeholder,
  usable,
  showEffort = true,
  defaultOpen,
}: ModelChoiceProps) {
  const { t } = useTranslation();
  const { entries, isLoading } = useProvidersSnapshot(serverId);
  const providers = useMemo(() => {
    const all = buildSelectableProviderSelectorProviders(entries, {
      selectedProvider: value?.provider ?? null,
    });
    if (!usable) return all;
    return all.map((provider) => restrictToUsable(provider, usable));
  }, [entries, usable, value?.provider]);

  const thinking = useMemo(() => {
    const entry = entries?.find((candidate) => candidate.provider === value?.provider);
    const model = entry?.models?.find((candidate) => candidate.id === value?.model);
    return {
      options: model?.thinkingOptions ?? [],
      fallback: model?.defaultThinkingOptionId ?? null,
    };
  }, [entries, value?.model, value?.provider]);
  const effortOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      thinking.options.map((option) => ({
        id: option.id,
        value: option.id,
        label: formatThinkingOptionLabel(option),
        testID: `model-choice-effort-${option.id}`,
      })),
    [thinking.options],
  );
  const effortId = value?.thinkingOptionId ?? thinking.fallback;
  const effortDisplay = useMemo<SelectFieldDisplay | null>(() => {
    const option = effortOptions.find((candidate) => candidate.id === effortId);
    return option ? { label: option.label } : null;
  }, [effortId, effortOptions]);

  const select = useCallback(
    (provider: string, model: string) => onChange({ provider, model, thinkingOptionId: null }),
    [onChange],
  );
  const selectEffort = useCallback(
    (thinkingOptionId: string) => {
      if (value) onChange({ ...value, thinkingOptionId });
    },
    [onChange, value],
  );
  const chosen = Boolean(value);
  const renderTrigger = useCallback(
    ({
      selectedModelLabel,
      onPress,
      disabled,
    }: {
      selectedModelLabel: string;
      onPress: () => void;
      disabled: boolean;
    }) => (
      <Button variant="outline" onPress={onPress} disabled={disabled}>
        {chosen ? selectedModelLabel : placeholder}
      </Button>
    ),
    [chosen, placeholder],
  );

  return (
    <View style={styles.row}>
      <CombinedModelSelector
        providers={providers}
        selectedProvider={value?.provider ?? ""}
        selectedModel={value?.model ?? ""}
        onSelect={select}
        isLoading={isLoading}
        serverId={serverId}
        renderTrigger={renderTrigger}
        desktopPlacement="top-start"
        defaultOpen={defaultOpen}
      />
      {showEffort && value && effortOptions.length > 0 ? (
        <View style={styles.effort}>
          <SelectField
            label={t("desktopBackground.model.effort")}
            field={false}
            value={effortId}
            selectedDisplay={effortDisplay}
            options={effortOptions}
            onChange={selectEffort}
            placeholder={t("desktopBackground.model.effort")}
            emptyText={t("desktopBackground.model.effort")}
            searchable={false}
            testID="model-choice-effort"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  effort: { minWidth: 140 },
}));
