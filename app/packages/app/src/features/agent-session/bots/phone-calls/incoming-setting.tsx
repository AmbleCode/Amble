import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { SelectFieldOption } from "@/components/ui/select-field";
import { PaneSelect } from "../settings/pane-fields";
import {
  INCOMING_CALL_SETTINGS,
  incomingCallSettingFor,
  type IncomingCallSetting,
} from "./incoming";
import { useIncomingCallPrefsStore } from "./incoming-store";

/** "When this Bot calls": Off by default, kept on this device only. */
export function IncomingCallSettingField({
  botId,
  callRules,
}: {
  botId: string;
  callRules?: readonly string[];
}) {
  const { t } = useTranslation();
  const value = useIncomingCallPrefsStore((state) =>
    incomingCallSettingFor(state.settings, { id: botId, callRules }),
  );
  const setSetting = useIncomingCallPrefsStore((state) => state.setSetting);
  const options = useMemo<SelectFieldOption<IncomingCallSetting>[]>(() => {
    const labels: Record<IncomingCallSetting, string> = {
      off: t("Don't ring"),
      ring: t("Ring"),
    };
    return INCOMING_CALL_SETTINGS.map((setting) => ({
      id: setting,
      value: setting,
      label: labels[setting],
      testID: `bot-settings-incoming-call-${setting}`,
    }));
  }, [t]);
  const selected = options.find((option) => option.value === value) ?? options[0]!;
  const selectedDisplay = useMemo(() => ({ label: selected.label }), [selected.label]);
  const change = useCallback(
    (next: IncomingCallSetting) => setSetting(botId, next),
    [botId, setSetting],
  );
  return (
    <View testID="bot-settings-incoming-call">
      <PaneSelect
        label={t("When this Bot calls")}
        value={value}
        selectedDisplay={selectedDisplay}
        placeholder={selected.label}
        emptyText={selected.label}
        options={options}
        onChange={change}
        hint={t("Amble must be open. Mic off until Answer.")}
      />
    </View>
  );
}
