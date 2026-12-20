import { useCallback, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useSessionStore } from "@/stores/session-store";
import { StyleSheet } from "react-native-unistyles";

const MAX_LIMIT_USD = 1_000_000;

/**
 * Monthly cap on provider-reported API cost. Empty means no cap. The host enforces it: new turns
 * are refused once the calendar month's priced spend reaches the limit. Unpriced calls are shown
 * but never count toward it.
 */
export function MonthlySpendLimitRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const limit = config?.monthlyApiLimitUsd;

  const save = useCallback(
    async (raw: string) => {
      const trimmed = raw.trim();
      let next: number | null = null;
      if (trimmed) {
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_LIMIT_USD) {
          setError(
            t("builtInTools.replyCosts.limitInvalid", {
              defaultValue: "Enter a USD amount from 0 to 1,000,000, or leave it empty.",
            }),
          );
          return;
        }
        next = Math.round(parsed * 100) / 100;
      }
      setSaving(true);
      setError(undefined);
      try {
        const saved = await patchConfig({ monthlyApiLimitUsd: next });
        if (!saved) throw new Error("MONTHLY_LIMIT_NOT_SAVED");
        setDraft(next === null ? "" : String(next));
      } catch {
        setError(
          t("builtInTools.replyCosts.limitSaveFailed", {
            defaultValue: "The monthly limit was not saved.",
          }),
        );
      } finally {
        setSaving(false);
      }
    },
    [patchConfig, t],
  );

  const saveDraft = useCallback(() => void save(draft), [draft, save]);
  const clear = useCallback(() => void save(""), [save]);

  // Absent on older hosts, which never send the field.
  if (limit === undefined) return null;
  return (
    <SettingsRow
      label={t("builtInTools.replyCosts.limitTitle", {
        defaultValue: "Monthly API spending limit",
      })}
      hint={t("builtInTools.replyCosts.limitHint", {
        defaultValue:
          "Stop new turns when this month's provider-reported cost reaches the amount, in USD. Leave empty for no limit. Calls without a reported price never count.",
      })}
      error={error}
      testID="host-page-monthly-api-limit"
    >
      <View style={styles.controls}>
        <EditingTextInput
          key={`limit-${limit ?? "none"}`}
          initialValue={limit === null ? "" : String(limit)}
          accessibilityLabel={t("builtInTools.replyCosts.limitTitle", {
            defaultValue: "Monthly API spending limit",
          })}
          testID="host-page-monthly-api-limit-input"
          placeholder={t("builtInTools.replyCosts.limitPlaceholder", {
            defaultValue: "No limit",
          })}
          onChangeText={setDraft}
          keyboardType="decimal-pad"
          maxLength={12}
          editable={owner && !saving}
          onSubmitEditing={saveDraft}
          style={styles.input}
        />
        <Button
          variant="outline"
          onPress={saveDraft}
          disabled={!owner || saving}
          testID="host-page-monthly-api-limit-save"
        >
          {t("common.actions.save", { defaultValue: "Save" })}
        </Button>
        {limit !== null ? (
          <Button
            variant="ghost"
            onPress={clear}
            disabled={!owner || saving}
            testID="host-page-monthly-api-limit-clear"
          >
            {t("builtInTools.replyCosts.limitClear", { defaultValue: "Clear" })}
          </Button>
        ) : null}
      </View>
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  controls: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  input: {
    minWidth: 110,
    borderRadius: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
  },
}));
