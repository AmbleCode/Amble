import { useCallback } from "react";
import { Text, View } from "react-native";
import type {
  MutableOrchestrationConfig,
  OrchestrationConfigPatch,
} from "@getpaseo/protocol/messages";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { useSessionStore } from "@/stores/session-store";

/** Opt-in, off by default: the orchestrating model picks a model for each subtask. */
export function OrchestrationModelSelection({
  config,
  serverId,
  disabled,
  onChange,
}: {
  config: MutableOrchestrationConfig | undefined;
  serverId: string;
  disabled: boolean;
  onChange: (patch: OrchestrationConfigPatch) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.multitaskModelSelection === true,
  );
  const change = useCallback(
    (autoSelectModels: boolean) => void onChange({ autoSelectModels }),
    [onChange],
  );
  if (!supported) return null;
  return (
    <View style={settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>
          {t("settings.host.modelOrchestration.autoSelectModelsTitle")}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {t("settings.host.modelOrchestration.autoSelectModelsHint")}
        </Text>
      </View>
      <Switch
        value={config?.autoSelectModels === true}
        onValueChange={change}
        disabled={disabled}
        accessibilityLabel={t("settings.host.modelOrchestration.autoSelectModelsTitle")}
        testID="orchestration-auto-select-models-switch"
      />
    </View>
  );
}
