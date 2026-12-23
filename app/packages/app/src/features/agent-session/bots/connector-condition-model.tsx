// Which model checks a rule's "Only if". The Bot chat's model unless the person picks another.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { ConnectorEventModel } from "@getpaseo/protocol/bot-knowledge";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { SelectFieldTrigger } from "@/components/ui/select-field";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { allowedModelProviders } from "./computer/allowed-model-providers";
import { requestBotsKnowledge } from "./host-capabilities";

export function ConditionModelRow({
  serverId,
  agentId,
  value,
  onChange,
}: {
  serverId: string;
  agentId: string;
  value: ConnectorEventModel | null;
  onChange(model: ConnectorEventModel | null): void;
}) {
  const { t } = useTranslation();
  const [models, setModels] = useState<Array<ConnectorEventModel & { label: string }>>([]);
  const catalog = useProvidersSnapshot(serverId, { cwd: null, enabled: true });
  useEffect(() => {
    let current = true;
    void requestBotsKnowledge(serverId, { action: "connector_models", agentId })
      .then((result) => {
        if (current && result.type === "connector-models") setModels(result.models);
        return undefined;
      })
      // Without a list the chat's model still applies.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [agentId, serverId]);
  const providers = useMemo(
    () => allowedModelProviders(models, catalog.entries, value?.provider ?? null),
    [catalog.entries, models, value?.provider],
  );
  const choose = useCallback(
    (provider: AgentProvider, model: string) => onChange({ provider, model }),
    [onChange],
  );
  const reset = useCallback(() => onChange(null), [onChange]);
  const retry = useCallback((provider: AgentProvider) => catalog.refresh([provider]), [catalog]);
  const trigger = useCallback(
    (state: {
      selectedModelLabel: string;
      disabled: boolean;
      isOpen: boolean;
      hovered: boolean;
      pressed: boolean;
    }): ReactNode => (
      <SelectFieldTrigger
        label={value ? state.selectedModelLabel : t("botsCheckIns.eventChatModel")}
        isPlaceholder={!value}
        placeholder={t("botsCheckIns.eventChatModel")}
        disabled={state.disabled}
        active={state.hovered || state.pressed || state.isOpen}
        testID="bot-event-model"
      />
    ),
    [t, value],
  );
  return (
    <SettingsRow label={t("botsCheckIns.eventCheckedBy")} layout="stacked">
      <CombinedModelSelector
        providers={providers}
        selectedProvider={value?.provider ?? ""}
        selectedModel={value?.model ?? ""}
        onSelect={choose}
        isLoading={catalog.isLoading || catalog.isFetching}
        onRetryProvider={retry}
        isRetryingProvider={catalog.isRefreshing}
        renderTrigger={trigger}
        triggerFill
        disabled={models.length === 0}
        serverId={serverId}
        desktopPlacement="bottom-start"
      />
      {value ? (
        <Button size="sm" variant="ghost" onPress={reset}>
          {t("botsCheckIns.eventUseChatModel")}
        </Button>
      ) : null}
    </SettingsRow>
  );
}
