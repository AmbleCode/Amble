import { useCallback, useEffect, useMemo, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { BotProactivitySettings } from "@getpaseo/protocol/bot-proactivity";
import { Button } from "@/components/ui/button";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { EditingTextInput } from "@/components/ui/text-input";
import { SettingsRow } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { PanelNote, PanelRow } from "./panel-shell";
import { runFrequencyLabel } from "../bot-dock/run-frequency";
import type { BotsHermesClient } from "./checkpoints-panel";
import { LOOK_CHOICES, lookChoiceOf, lookSettingsOf, type LookChoice } from "./look-choice";

const toLines = (items: readonly string[]) => items.join("\n");
const fromLines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);

/**
 * Owner-only. What the person wants from proactive Bots: whether they look in the background, at
 * which times, what to bring up and what to leave alone. It grants no permission; Amble's own
 * approvals still decide what a Bot may do.
 */
export function BotProactivityPanel({ client }: { client: BotsHermesClient }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<BotProactivitySettings | null>(null);
  const [wants, setWants] = useState("");
  const [avoid, setAvoid] = useState("");
  const [allowed, setAllowed] = useState("");
  const [style, setStyle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const adopt = useCallback((next: BotProactivitySettings) => {
    setSettings(next);
    setWants(toLines(next.wantsToHear));
    setAvoid(toLines(next.doNotWantToHear));
    setAllowed(toLines(next.allowedWithoutAsking));
    setStyle(next.style);
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const next = await client.botProactivity({ action: "get" });
        if (live) adopt(next);
      } catch {
        if (live) setError(t("botsProactivity.unavailable"));
      }
    })();
    return () => {
      live = false;
    };
  }, [adopt, client, t]);

  const save = useCallback(
    async (change: Partial<BotProactivitySettings>) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        adopt(await client.botProactivity({ action: "set", settings: change }));
        setNotice(t("botsProactivity.saved"));
      } catch {
        setError(t("botsProactivity.saveError"));
      } finally {
        setBusy(false);
      }
    },
    [adopt, client, t],
  );

  const choiceLabel = useCallback(
    (choice: LookChoice): string => {
      switch (choice) {
        case "never":
          return t("botsProactivity.lookNever");
        case "morning":
        case "afternoon":
        case "evening":
          return t(`botsProactivity.${choice}`);
        case "morning-evening":
          return t("botsProactivity.lookMorningEvening");
        case "all-day":
          return t("botsProactivity.lookAllDay");
        default:
          return runFrequencyLabel(choice, (key) => t(key));
      }
    },
    [t],
  );
  const lookOptions = useMemo<SelectFieldOption<LookChoice>[]>(
    () => LOOK_CHOICES.map((value) => ({ id: value, value, label: choiceLabel(value) })),
    [choiceLabel],
  );
  const lookChoice = settings ? lookChoiceOf(settings) : null;
  // A mix of times that only a Bot could have saved has no row; show its parts instead.
  const lookDisplay = useMemo(() => {
    if (!settings) return null;
    if (lookChoice) return { label: choiceLabel(lookChoice) };
    return {
      label: settings.lookTimes.map((slot) => t(`botsProactivity.${slot}`)).join(", "),
    };
  }, [choiceLabel, lookChoice, settings, t]);

  return (
    <>
      <SettingsRow label={t("botsProactivity.enable")} hint={t("botsProactivity.enableHint")}>
        <Switch
          value={settings?.enabled === true}
          disabled={busy || !settings}
          onValueChange={(value) => void save({ enabled: value })}
          accessibilityLabel={t("botsProactivity.enable")}
          testID="bot-proactivity-enabled"
        />
      </SettingsRow>
      <PanelRow>
        <SelectField
          label={t("botsProactivity.lookWhen")}
          size="sm"
          value={lookChoice}
          selectedDisplay={lookDisplay}
          options={lookOptions}
          onChange={(choice) => void save(lookSettingsOf(choice))}
          placeholder={t("botsProactivity.lookWhenPlaceholder")}
          emptyText={t("botsProactivity.lookWhenPlaceholder")}
          disabled={busy || !settings || !settings.enabled}
          testID="bot-proactivity-look"
          triggerTestID="bot-proactivity-look-button"
        />
      </PanelRow>
      <PanelRow>
        <Text style={settingsStyles.rowTitle}>{t("botsProactivity.wants")}</Text>
        <EditingTextInput
          multiline
          initialValue={wants}
          key={`wants:${settings ? "ready" : "wait"}`}
          onChangeText={setWants}
          placeholder={t("botsProactivity.wantsPlaceholder")}
          placeholderTextColor={styles.placeholder.color}
          style={styles.input}
          accessibilityLabel={t("botsProactivity.wants")}
          testID="bot-proactivity-wants"
        />
        <Text style={settingsStyles.rowTitle}>{t("botsProactivity.avoid")}</Text>
        <EditingTextInput
          multiline
          initialValue={avoid}
          key={`avoid:${settings ? "ready" : "wait"}`}
          onChangeText={setAvoid}
          placeholder={t("botsProactivity.avoidPlaceholder")}
          placeholderTextColor={styles.placeholder.color}
          style={styles.input}
          accessibilityLabel={t("botsProactivity.avoid")}
          testID="bot-proactivity-avoid"
        />
        <Text style={settingsStyles.rowTitle}>{t("botsProactivity.allowed")}</Text>
        <EditingTextInput
          multiline
          initialValue={allowed}
          key={`allowed:${settings ? "ready" : "wait"}`}
          onChangeText={setAllowed}
          placeholder={t("botsProactivity.allowedPlaceholder")}
          placeholderTextColor={styles.placeholder.color}
          style={styles.input}
          accessibilityLabel={t("botsProactivity.allowed")}
          testID="bot-proactivity-allowed"
        />
        <Text style={settingsStyles.rowHint}>{t("botsProactivity.allowedNote")}</Text>
        <Text style={settingsStyles.rowTitle}>{t("botsProactivity.style")}</Text>
        <EditingTextInput
          initialValue={style}
          key={`style:${settings ? "ready" : "wait"}`}
          onChangeText={setStyle}
          placeholder={t("botsProactivity.stylePlaceholder")}
          placeholderTextColor={styles.placeholder.color}
          style={styles.line}
          accessibilityLabel={t("botsProactivity.style")}
          testID="bot-proactivity-style"
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !settings}
          onPress={() =>
            void save({
              wantsToHear: fromLines(wants),
              doNotWantToHear: fromLines(avoid),
              allowedWithoutAsking: fromLines(allowed),
              style: style.trim(),
            })
          }
          testID="bot-proactivity-save"
        >
          {t("botsProactivity.save")}
        </Button>
      </PanelRow>
      {error ? <PanelNote text={error} error /> : null}
      {notice ? <PanelNote text={notice} /> : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  input: {
    minHeight: 72,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    textAlignVertical: "top",
  },
  line: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  placeholder: { color: theme.colors.foregroundMuted },
}));
