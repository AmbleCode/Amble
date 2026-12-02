import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import type {
  MutableOrchestrationConfig,
  OrchestrationConfigPatch,
} from "@getpaseo/protocol/messages";
import { useTranslation } from "react-i18next";
import { SelectField } from "@/components/ui/select-field";
import { settingsStyles } from "@/styles/settings";
import { useSessionStore } from "@/stores/session-store";
import { OrchestrationConcurrency } from "./orchestration-concurrency";

const options = Array.from({ length: 10 }, (_, index) => ({
  id: String(index + 1),
  value: index + 1,
  label: String(index + 1),
  testID: `orchestration-worker-limit-${index + 1}`,
}));

export function OrchestrationWorkerLimit({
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
    (state) => state.sessions[serverId]?.serverInfo?.features?.multitaskDispatch === true,
  );
  const unlimitedSupported = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.features?.multitaskUnlimitedConcurrency === true,
  );
  const value = config?.maxWorkers ?? 10;
  const display = useMemo(() => ({ label: String(value) }), [value]);
  const change = useCallback((next: number) => void onChange({ maxWorkers: next }), [onChange]);
  const changeConcurrency = useCallback(
    (maxConcurrentWorkers: number | null) => onChange({ maxConcurrentWorkers }),
    [onChange],
  );
  if (unlimitedSupported)
    return (
      <OrchestrationConcurrency
        key={serverId}
        limit={
          config?.maxConcurrentWorkers !== undefined
            ? config.maxConcurrentWorkers
            : (config?.maxWorkers ?? null)
        }
        disabled={disabled}
        onChange={changeConcurrency}
      />
    );
  if (!supported)
    return (
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowHint}>
            {t("settings.host.modelOrchestration.workerLimitUnavailable", {
              defaultValue: "Update this computer's Amble host to set a worker limit.",
            })}
          </Text>
        </View>
      </View>
    );
  return (
    <View style={settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <SelectField
          testID="orchestration-worker-limit-field"
          label={t("settings.host.modelOrchestration.workerLimit", {
            defaultValue: "Workers per task",
          })}
          hint={t("settings.host.modelOrchestration.workerLimitHint", {
            defaultValue:
              "Limits Amble-managed workers for each task on this computer. Running workers keep their work.",
          })}
          value={value}
          selectedDisplay={display}
          options={options}
          onChange={change}
          disabled={disabled}
          searchable={false}
          placeholder="10"
          emptyText=""
          triggerTestID="orchestration-worker-limit"
        />
      </View>
    </View>
  );
}
