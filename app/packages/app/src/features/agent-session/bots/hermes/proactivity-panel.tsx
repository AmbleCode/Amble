import { useCallback, useEffect, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { BotProactivitySettings } from "@getpaseo/protocol/bot-proactivity";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { EditingTextInput } from "@/components/ui/text-input";
import { SettingsRow } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { PanelNote, PanelRow } from "./panel-shell";
import type { BotsHermesClient } from "./checkpoints-panel";

type LookSlot = BotProactivitySettings["lookTimes"][number];
const SLOTS: readonly LookSlot[] = ["morning", "afternoon", "evening"];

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
        if (live) setError(t("Proactivity settings are not available right now."));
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
        setNotice(t("Saved."));
      } catch {
        setError(t("Proactivity settings could not be saved."));
      } finally {
        setBusy(false);
      }
    },
    [adopt, client, t],
  );

  const slotLabel = (slot: LookSlot) =>
    slot === "morning" ? t("Morning") : slot === "afternoon" ? t("Afternoon") : t("Evening");

  return (
    <>
      <SettingsRow
        label={t("Work proactively")}
        hint={t("Bots may bring up things you did not ask about, and look in the background.")}
      >
        <Switch
          value={settings?.enabled === true}
          disabled={busy || !settings}
          onValueChange={(value) => void save({ enabled: value })}
          accessibilityLabel={t("Work proactively")}
          testID="bot-proactivity-enabled"
        />
      </SettingsRow>
      {SLOTS.map((slot) => (
        <SettingsRow
          key={slot}
          label={t("Look in the {{slot}}", { slot: slotLabel(slot).toLowerCase() })}
        >
          <Switch
            value={settings?.lookTimes.includes(slot) === true}
            disabled={busy || !settings || !settings.enabled}
            onValueChange={(value) =>
              void save({
                lookTimes: value
                  ? SLOTS.filter((s) => s === slot || settings?.lookTimes.includes(s))
                  : (settings?.lookTimes ?? []).filter((s) => s !== slot),
              })
            }
            accessibilityLabel={slotLabel(slot)}
            testID={`bot-proactivity-${slot}`}
          />
        </SettingsRow>
      ))}
      <PanelRow>
        <Text style={settingsStyles.rowTitle}>{t("What you want to hear about")}</Text>
        <EditingTextInput
          multiline
          initialValue={wants}
          key={`wants:${settings ? "ready" : "wait"}`}
          onChangeText={setWants}
          placeholder={t("One per line, for example: changes to my trips")}
          placeholderTextColor={styles.placeholder.color}
          style={styles.input}
          accessibilityLabel={t("What you want to hear about")}
          testID="bot-proactivity-wants"
        />
        <Text style={settingsStyles.rowTitle}>{t("What you do not want to hear about")}</Text>
        <EditingTextInput
          multiline
          initialValue={avoid}
          key={`avoid:${settings ? "ready" : "wait"}`}
          onChangeText={setAvoid}
          placeholder={t("One per line, for example: newsletters")}
          placeholderTextColor={styles.placeholder.color}
          style={styles.input}
          accessibilityLabel={t("What you do not want to hear about")}
          testID="bot-proactivity-avoid"
        />
        <Text style={settingsStyles.rowTitle}>
          {t("What Bots may do without asking you first")}
        </Text>
        <EditingTextInput
          multiline
          initialValue={allowed}
          key={`allowed:${settings ? "ready" : "wait"}`}
          onChangeText={setAllowed}
          placeholder={t("One per line, for example: add events to my calendar")}
          placeholderTextColor={styles.placeholder.color}
          style={styles.input}
          accessibilityLabel={t("What Bots may do without asking you first")}
          testID="bot-proactivity-allowed"
        />
        <Text style={settingsStyles.rowHint}>
          {t("This tells Bots your wishes. Amble still asks before it sends, deletes or spends.")}
        </Text>
        <Text style={settingsStyles.rowTitle}>{t("How you like it")}</Text>
        <EditingTextInput
          initialValue={style}
          key={`style:${settings ? "ready" : "wait"}`}
          onChangeText={setStyle}
          placeholder={t("For example: short, once a day")}
          placeholderTextColor={styles.placeholder.color}
          style={styles.line}
          accessibilityLabel={t("How you like it")}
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
          {t("Save")}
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
