import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { INCOMING_CALL_SETTINGS, type IncomingCallSetting } from "./incoming";
import { useIncomingCallPrefsStore } from "./incoming-store";

/** "When this Bot calls": Off by default, kept on this device only. */
export function IncomingCallSettingField({ botId }: { botId: string }) {
  const { t } = useTranslation();
  const value = useIncomingCallPrefsStore((state) => state.settings[botId] ?? "off");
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
      testID: `song-settings-incoming-call-${setting}`,
    }));
  }, [t]);
  const selected = options.find((option) => option.value === value) ?? options[0]!;
  const selectedDisplay = useMemo(() => ({ label: selected.label }), [selected.label]);
  const change = useCallback(
    (next: IncomingCallSetting) => setSetting(botId, next),
    [botId, setSetting],
  );
  return (
    <View testID="song-settings-incoming-call">
      <SelectField
        label={t("When this Bot calls")}
        value={value}
        selectedDisplay={selectedDisplay}
        placeholder={selected.label}
        emptyText={selected.label}
        options={options}
        onChange={change}
        hint={t(
          "Rings on this device only while Amble is open. The microphone turns on only if you tap Answer.",
        )}
      />
    </View>
  );
}
