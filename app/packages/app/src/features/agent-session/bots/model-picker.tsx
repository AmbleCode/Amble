import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  buildSelectableProviderSelectorProviders,
  getAllProviderModelRows,
} from "@/provider-selection/provider-selection";
import type { Dot, BotsModelBinding } from "./model";
import { styles } from "./styles";

function modelNotice(input: {
  serverId: string | null;
  connected: boolean;
  error: string | null;
  supported: boolean;
  loading: boolean;
  count: number;
}): string | null {
  if (!input.serverId) return "Choose a computer to see its models.";
  if (!input.connected)
    return "Connect this computer to choose a model. Your saved choice is retained.";
  if (input.error) return "Could not load models. Open the picker to retry.";
  if (!input.supported)
    return "This computer does not support model discovery. Choose its model in the chat composer.";
  if (!input.loading && !input.count)
    return "No models are available on this computer. Set up a model connection in AI & Agents.";
  return null;
}

export function BotsModelPicker({
  dot,
  serverId,
  onChange,
}: {
  dot: Dot;
  serverId: string | null;
  onChange(dotId: string, binding: BotsModelBinding | null): void;
}) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId ?? "");
  const catalog = useProvidersSnapshot(serverId, { cwd: null });
  const binding = dot.modelBinding;
  const selected = binding?.serverId === serverId ? binding : null;
  const providers = useMemo(
    () =>
      buildSelectableProviderSelectorProviders(catalog.entries, {
        isConnected: connected,
        selectedProvider: selected?.provider ?? null,
      }),
    [catalog.entries, connected, selected?.provider],
  );
  const rows = useMemo(() => getAllProviderModelRows(providers), [providers]);
  const select = useCallback(
    (provider: string, model: string) => {
      if (
        !serverId ||
        !connected ||
        !rows.some((row) => row.provider === provider && row.modelId === model)
      )
        return;
      onChange(dot.id, { serverId, provider, model });
    },
    [serverId, connected, rows, onChange, dot.id],
  );
  const clear = useCallback(() => onChange(dot.id, null), [onChange, dot.id]);
  const { refetchIfStale } = catalog;
  const refresh = useCallback(
    () => refetchIfStale(selected?.provider),
    [refetchIfStale, selected?.provider],
  );
  const notice = modelNotice({
    serverId,
    connected,
    error: catalog.error,
    supported: catalog.supportsSnapshot,
    loading: catalog.isLoading,
    count: providers.length,
  });
  return (
    <View style={styles.section} testID="song-model-picker">
      <Field label={t("Model")}>
        <CombinedModelSelector
          key={serverId ?? "no-computer"}
          serverId={serverId}
          providers={providers}
          selectedProvider={selected?.provider ?? ""}
          selectedModel={selected?.model ?? ""}
          onSelect={select}
          onOpen={refresh}
          isLoading={catalog.isLoading}
          disabled={!serverId || !connected || !catalog.supportsSnapshot}
        />
      </Field>
      {!!binding && (
        <Text style={styles.muted}>
          {t("Saved model: {{provider}} · {{model}}", {
            provider: binding.provider,
            model: binding.model || t("Provider default"),
          })}
        </Text>
      )}
      {!!notice && (
        <Text
          accessibilityRole={catalog.error ? "alert" : undefined}
          style={catalog.error ? styles.error : styles.muted}
        >
          {t(notice)}
        </Text>
      )}
      {!!binding && (
        <Button size="sm" variant="ghost" onPress={clear}>
          {t("Choose model in composer")}
        </Button>
      )}
      <Text style={styles.muted}>
        {t(
          "Applies to new chats with this specialist. Existing conversations keep their current model.",
        )}
      </Text>
    </View>
  );
}
