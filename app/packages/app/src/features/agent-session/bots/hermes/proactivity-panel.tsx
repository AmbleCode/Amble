import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { BotProactivitySettings } from "@getpaseo/protocol/bot-proactivity";
import { Button } from "@/components/ui/button";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SettingsRow } from "@/components/settings";
import { PanelNote, PanelRow } from "./panel-shell";
import { runFrequencyLabel } from "../bot-dock/run-frequency";
import type { BotsHermesClient } from "./client";
import { LOOK_CHOICES, lookChoiceOf, lookSettingsOf, type LookChoice } from "./look-choice";

const DAILY_LIMITS = [1, 3, 5, 10, 20, 50];
const toLines = (items: readonly string[]) => items.join("\n");
// Comma, semicolon and their full-width and Arabic forms.
const SEPARATORS = /[,;，；、،؛]/;
/** One entry per line, comma or semicolon. A saved entry left as it was is not split. */
const fromLines = (text: string, saved: readonly string[]) =>
  text
    .split("\n")
    .flatMap((line) => (saved.includes(line.trim()) ? [line] : line.split(SEPARATORS)))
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
  const limitLabel = useCallback(
    (limit: number | null | undefined) => (limit ? String(limit) : t("botsProactivity.noLimit")),
    [t],
  );
  // "0" stands for no limit; a saved number outside the list still shows as itself.
  const limitOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      [null, ...DAILY_LIMITS].map((limit) => ({
        id: String(limit ?? 0),
        value: String(limit ?? 0),
        label: limitLabel(limit),
      })),
    [limitLabel],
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
      {settings?.skipQuietLooks === undefined ? null : (
        <SettingsRow
          label={t("botsProactivity.skipQuiet")}
          hint={t("botsProactivity.skipQuietHint")}
        >
          <Switch
            value={settings.skipQuietLooks}
            disabled={busy || !settings.enabled}
            onValueChange={(value) => void save({ skipQuietLooks: value })}
            accessibilityLabel={t("botsProactivity.skipQuiet")}
            testID="bot-proactivity-skip-quiet"
          />
        </SettingsRow>
      )}
      {/* A computer that keeps no limit sends none, and gets no row. */}
      {settings && settings.dailyLookLimit !== undefined ? (
        <PanelRow>
          <SelectField
            label={t("botsProactivity.dailyLimit")}
            hint={t("botsProactivity.dailyLimitHint")}
            size="sm"
            value={String(settings.dailyLookLimit ?? 0)}
            selectedDisplay={{ label: limitLabel(settings.dailyLookLimit) }}
            options={limitOptions}
            onChange={(value) => void save({ dailyLookLimit: Number(value) || null })}
            placeholder={t("botsProactivity.noLimit")}
            emptyText={t("botsProactivity.noLimit")}
            disabled={busy || !settings.enabled}
            testID="bot-proactivity-limit"
            triggerTestID="bot-proactivity-limit-button"
          />
        </PanelRow>
      ) : null}
      <PanelRow>
        <Field label={t("botsProactivity.wants")}>
          <FormTextInput
            multiline
            inputStyle={styles.multiline}
            initialValue={wants}
            key={`wants:${settings ? "ready" : "wait"}`}
            onChangeText={setWants}
            placeholder={t("botsProactivity.wantsPlaceholder")}
            size="sm"
            accessibilityLabel={t("botsProactivity.wants")}
            testID="bot-proactivity-wants"
          />
        </Field>
        <Field label={t("botsProactivity.avoid")}>
          <FormTextInput
            multiline
            inputStyle={styles.multiline}
            initialValue={avoid}
            key={`avoid:${settings ? "ready" : "wait"}`}
            onChangeText={setAvoid}
            placeholder={t("botsProactivity.avoidPlaceholder")}
            size="sm"
            accessibilityLabel={t("botsProactivity.avoid")}
            testID="bot-proactivity-avoid"
          />
        </Field>
        <Field label={t("botsProactivity.allowed")} hint={t("botsProactivity.allowedNote")}>
          <FormTextInput
            multiline
            inputStyle={styles.multiline}
            initialValue={allowed}
            key={`allowed:${settings ? "ready" : "wait"}`}
            onChangeText={setAllowed}
            placeholder={t("botsProactivity.allowedPlaceholder")}
            size="sm"
            accessibilityLabel={t("botsProactivity.allowed")}
            testID="bot-proactivity-allowed"
          />
        </Field>
        <Field label={t("botsProactivity.style")}>
          <FormTextInput
            initialValue={style}
            key={`style:${settings ? "ready" : "wait"}`}
            onChangeText={setStyle}
            placeholder={t("botsProactivity.stylePlaceholder")}
            size="sm"
            accessibilityLabel={t("botsProactivity.style")}
            testID="bot-proactivity-style"
          />
        </Field>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !settings}
          onPress={() =>
            void save({
              wantsToHear: fromLines(wants, settings?.wantsToHear ?? []),
              doNotWantToHear: fromLines(avoid, settings?.doNotWantToHear ?? []),
              allowedWithoutAsking: fromLines(allowed, settings?.allowedWithoutAsking ?? []),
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

const styles = StyleSheet.create(() => ({
  multiline: { minHeight: 72, textAlignVertical: "top" },
}));
