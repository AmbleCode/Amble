import { useCallback } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { RowHintText } from "@/components/settings/row-hint-text";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";

export type AmbleControlMode = "ask" | "allowed_apps";

export interface AmbleControlState {
  enabled: boolean;
  mode: AmbleControlMode;
  /** Whether Bots may also control Amble. Set from the Bots settings, kept here as it is. */
  bots?: boolean;
}

/**
 * The owner's switch for letting an agent control Amble itself. Off keeps the original rule that
 * Amble is never a target. The warning stays visible under the switch, on or off, because
 * controlling Amble lets an agent change Amble itself.
 */
export function AmbleControlSetting({
  value,
  pending,
  failed,
  onChange,
}: {
  value: AmbleControlState;
  pending: boolean;
  failed: boolean;
  onChange: (next: AmbleControlState) => void;
}) {
  const { t } = useTranslation();

  const toggle = useCallback(
    (enabled: boolean) => {
      if (!enabled) {
        onChange({ ...value, enabled: false });
        return;
      }
      void confirmDialog({
        title: t("computerUseAmble.confirmTitle"),
        message: t("computerUseAmble.confirmMessage"),
        confirmLabel: t("computerUseAmble.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed) onChange({ ...value, enabled: true });
        return undefined;
      });
    },
    [onChange, t, value],
  );
  const chooseAsk = useCallback(() => onChange({ ...value, mode: "ask" }), [onChange, value]);
  const chooseAllowed = useCallback(
    () => onChange({ ...value, mode: "allowed_apps" }),
    [onChange, value],
  );

  return (
    <View testID="computer-use-amble-control">
      <View style={settingsStyles.rowBorder}>
        <SettingsRow
          label={t("computerUseAmble.title")}
          hint={
            <>
              <RowHintText>{t("computerUseAmble.hint")}</RowHintText>
              <RowHintText testID="computer-use-amble-warning">
                {t("computerUseAmble.warning")}
              </RowHintText>
            </>
          }
          error={failed ? t("computerUseAmble.saveFailed") : undefined}
        >
          <Switch
            value={value.enabled}
            onValueChange={toggle}
            disabled={pending}
            accessibilityLabel={t("computerUseAmble.title")}
            testID="computer-use-amble-toggle"
          />
        </SettingsRow>
      </View>
      {value.enabled ? (
        <View style={settingsStyles.rowBorder}>
          <SettingsRow
            label={t("computerUseAmble.modeLabel")}
            hint={
              <>
                <RowHintText>
                  {t(
                    value.mode === "ask"
                      ? "computerUseAmble.modeAskHint"
                      : "computerUseAmble.modeAllowedHint",
                  )}
                </RowHintText>
                <RowHintText>{t("computerUseAmble.safeguards")}</RowHintText>
              </>
            }
          >
            <View accessibilityRole="radiogroup">
              <Button
                variant={value.mode === "ask" ? "default" : "outline"}
                size="sm"
                onPress={chooseAsk}
                disabled={pending}
                accessibilityRole="radio"
                accessibilityState={{ checked: value.mode === "ask" }}
                testID="computer-use-amble-mode-ask"
              >
                {t("computerUseAmble.modeAsk")}
              </Button>
              <Button
                variant={value.mode === "allowed_apps" ? "default" : "outline"}
                size="sm"
                onPress={chooseAllowed}
                disabled={pending}
                accessibilityRole="radio"
                accessibilityState={{ checked: value.mode === "allowed_apps" }}
                testID="computer-use-amble-mode-allowed"
              >
                {t("computerUseAmble.modeAllowed")}
              </Button>
            </View>
          </SettingsRow>
        </View>
      ) : null}
    </View>
  );
}
