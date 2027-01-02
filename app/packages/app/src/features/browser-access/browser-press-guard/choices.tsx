import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsRow, SettingsSwitch } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import type {
  BrowserPressCardChoice,
  BrowserPressFieldMode,
  BrowserPressGuardChange,
  BrowserPressGuardSettings,
} from "./model";

const CARDS: readonly BrowserPressCardChoice[] = ["script", "send", "upload", "delete", "keys"];

type Change = (change: BrowserPressGuardChange) => unknown;
type Warned = BrowserPressCardChoice | "password" | "code" | "payments" | "all";

/** Applies a change that stops asking only after the person confirms what can then happen. */
function useConfirmed(onChange: Change) {
  const { t } = useTranslation();
  return useCallback(
    async (warned: Warned, change: BrowserPressGuardChange) => {
      const confirmed = await confirmDialog({
        title: t("browserPressGuard.confirmTitle"),
        message: t(`browserPressGuard.warn.${warned}`),
        confirmLabel: t("browserPressGuard.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
        defaultCancel: true,
      });
      if (confirmed) onChange(change);
    },
    [onChange, t],
  );
}

/** Which kinds of browser card the person is asked. Turning any of them off is confirmed. */
export function PressChoices({
  settings,
  onChange,
}: {
  settings: BrowserPressGuardSettings;
  onChange: Change;
}) {
  const { t } = useTranslation();
  const confirmed = useConfirmed(onChange);
  const askAll = useCallback(() => onChange({ askAll: true }), [onChange]);
  const askNone = useCallback(() => void confirmed("all", { askAll: false }), [confirmed]);
  const fieldOptions = useMemo(
    () =>
      (["scripts", "ask", "off"] as const).map((value) => ({
        value,
        label: t(`browserPressGuard.mode.${value}`),
        testID: `browser-press-field-${value}`,
      })),
    [t],
  );
  const paymentOptions = useMemo(
    () =>
      (["ask", "off"] as const).map((value) => ({
        value,
        label: t(`browserPressGuard.mode.${value}`),
        testID: `browser-press-payments-${value}`,
      })),
    [t],
  );
  const changePayments = useCallback(
    (payments: "ask" | "off") => {
      if (payments === "off") void confirmed("payments", { payments });
      else onChange({ payments });
    },
    [confirmed, onChange],
  );
  const perKind = settings.level === "ask";

  return (
    <View testID="browser-press-choices">
      <View style={settingsStyles.rowBorder}>
        <SettingsRow label={t("browserPressGuard.askBefore")} layout="stacked">
          {perKind ? (
            <View style={styles.buttons}>
              <Button variant="outline" size="sm" onPress={askAll} testID="browser-press-ask-all">
                {t("browserPressGuard.askAll")}
              </Button>
              <Button variant="outline" size="sm" onPress={askNone} testID="browser-press-ask-none">
                {t("browserPressGuard.askNone")}
              </Button>
            </View>
          ) : null}
        </SettingsRow>
      </View>
      {perKind
        ? CARDS.map((card) => (
            <CardRow
              key={card}
              card={card}
              ask={!settings.unasked?.includes(card)}
              onChange={onChange}
              confirmed={confirmed}
            />
          ))
        : null}
      <View style={settingsStyles.rowBorder}>
        <SettingsRow
          label={t("browserPressGuard.paymentsTitle")}
          hint={t("browserPressGuard.paymentsHint")}
          layout="stacked"
        >
          <View style={styles.control}>
            <SegmentedControl
              options={paymentOptions}
              value={settings.payments ?? "ask"}
              onValueChange={changePayments}
              size="sm"
            />
          </View>
        </SettingsRow>
      </View>
      {(["password", "code"] as const).map((field) => (
        <FieldRow
          key={field}
          field={field}
          mode={settings[field] ?? "scripts"}
          options={fieldOptions}
          onChange={onChange}
          confirmed={confirmed}
        />
      ))}
    </View>
  );
}

function CardRow({
  card,
  ask,
  onChange,
  confirmed,
}: {
  card: BrowserPressCardChoice;
  ask: boolean;
  onChange: Change;
  confirmed: ReturnType<typeof useConfirmed>;
}) {
  const { t } = useTranslation();
  const title = t(`browserPressGuard.card.${card}`);
  const change = useCallback(
    (next: boolean) => {
      if (next) onChange({ card, ask: true });
      else void confirmed(card, { card, ask: false });
    },
    [card, confirmed, onChange],
  );
  return (
    <View style={settingsStyles.rowBorder}>
      <SettingsSwitch
        label={title}
        value={ask}
        onValueChange={change}
        testID={`browser-press-card-${card}`}
      />
    </View>
  );
}

function FieldRow({
  field,
  mode,
  options,
  onChange,
  confirmed,
}: {
  field: "password" | "code";
  mode: BrowserPressFieldMode;
  options: { value: BrowserPressFieldMode; label: string; testID: string }[];
  onChange: Change;
  confirmed: ReturnType<typeof useConfirmed>;
}) {
  const { t } = useTranslation();
  const change = useCallback(
    (next: BrowserPressFieldMode) => {
      if (next === "off") void confirmed(field, { field, mode: next });
      else onChange({ field, mode: next });
    },
    [confirmed, field, onChange],
  );
  return (
    <View style={settingsStyles.rowBorder}>
      <SettingsRow
        label={t(`browserPressGuard.${field}Title`)}
        hint={t("browserPressGuard.fieldHint")}
        layout="stacked"
      >
        <View style={styles.control}>
          <SegmentedControl options={options} value={mode} onValueChange={change} size="sm" />
        </View>
      </SettingsRow>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginTop: theme.spacing[2],
  },
  control: { alignSelf: "flex-start", marginTop: theme.spacing[2] },
}));
