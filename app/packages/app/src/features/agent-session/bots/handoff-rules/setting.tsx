import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { BotHandoffRule } from "@getpaseo/protocol/bot-handoff-rules";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useHostFeature } from "@/runtime/host-features";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { PaneInset } from "../settings/pane-fields";
import { readHandoffRule, saveHandoffRule } from "./sync";

interface Choice {
  id: string;
  name: string;
}

type Problem = "failed" | "partial" | null;

/** Bot settings: who this Bot may hand work to. Shown only for a computer that enforces it. */
export function BotHandoffRuleSetting(props: {
  botId: string;
  serverId: string;
  bots: readonly Choice[];
}) {
  const supported = useHostFeature(props.serverId, "botHandoffRules") === true;
  return supported ? <Rule key={`${props.serverId}:${props.botId}`} {...props} /> : null;
}

function Rule({
  botId,
  serverId,
  bots,
}: {
  botId: string;
  serverId: string;
  bots: readonly Choice[];
}) {
  const { t } = useTranslation();
  const [rule, setRule] = useState<BotHandoffRule | null>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    setProblem(null);
    try {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) throw new Error("BOTS_UNAVAILABLE");
      setRule(await readHandoffRule(client, botId));
    } catch {
      setProblem("failed");
    }
  }, [botId, serverId]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(
    async (next: BotHandoffRule) => {
      setSaving(true);
      setProblem(null);
      try {
        const store = getHostRuntimeStore();
        const home = store.getClient(serverId);
        if (!home) throw new Error("BOTS_UNAVAILABLE");
        const others = Object.entries(useSessionStore.getState().sessions).flatMap(
          ([id, session]) => {
            if (id === serverId || session.serverInfo?.features?.botHandoffRules !== true)
              return [];
            const client = store.getClient(id);
            return client ? [client] : [];
          },
        );
        const saved = await saveHandoffRule({ botId, rule: next, home, others });
        setRule(saved.rule);
        setProblem(saved.complete ? null : "partial");
      } catch {
        setProblem("failed");
      } finally {
        setSaving(false);
      }
    },
    [botId, serverId],
  );

  const options = useMemo(
    () =>
      (["default", "none", "only"] as const).map((value) => ({
        value,
        label: t(`botsHandoffRules.${value}`),
        disabled: saving,
        testID: `bot-handoff-rule-${value}`,
      })),
    [saving, t],
  );
  const changeMode = useCallback(
    (mode: BotHandoffRule["mode"]) => void save({ mode, botIds: rule?.botIds ?? [] }),
    [rule, save],
  );
  const toggle = useCallback(
    (id: string) => {
      if (!rule || saving) return;
      const botIds = rule.botIds.includes(id)
        ? rule.botIds.filter((value) => value !== id)
        : [...rule.botIds, id];
      void save({ mode: "only", botIds });
    },
    [rule, save, saving],
  );
  const others = bots.filter((bot) => bot.id !== botId);

  return (
    <SettingsSection title={t("botsHandoffRules.title")} testID="bot-settings-handoff-rule">
      <SettingsCard>
        <PaneInset>
          {rule ? (
            <>
              <SegmentedControl
                options={options}
                value={rule.mode}
                onValueChange={changeMode}
                wrap
              />
              <Text style={styles.note}>{t(`botsHandoffRules.${rule.mode}Hint`)}</Text>
              {rule.mode === "default" ? null : (
                <Text style={styles.note}>{t("botsHandoffRules.limits")}</Text>
              )}
            </>
          ) : null}
          {!rule && !problem ? (
            <Text style={styles.note}>{t("botsHandoffRules.loading")}</Text>
          ) : null}
          {rule?.mode === "only" && others.length === 0 ? (
            <Text style={styles.note}>{t("botsHandoffRules.noBots")}</Text>
          ) : null}
          {problem ? (
            <>
              <Text accessibilityRole="alert" style={styles.note}>
                {t(`botsHandoffRules.${problem}`, { code: "BOT_HANDOFF_RULES_UNAVAILABLE" })}
              </Text>
              <Button variant="outline" size="sm" onPress={load}>
                {t("botsHandoffRules.retry")}
              </Button>
            </>
          ) : null}
        </PaneInset>
        {rule?.mode === "only"
          ? others.map((bot) => (
              <ChoiceRow
                key={bot.id}
                id={bot.id}
                name={bot.name.trim() || t("botsHandoffRules.unnamed")}
                checked={rule.botIds.includes(bot.id)}
                disabled={saving}
                onToggle={toggle}
              />
            ))
          : null}
      </SettingsCard>
    </SettingsSection>
  );
}

function ChoiceRow({
  id,
  name,
  checked,
  disabled,
  onToggle,
}: {
  id: string;
  name: string;
  checked: boolean;
  disabled: boolean;
  onToggle(id: string): void;
}) {
  const press = useCallback(() => onToggle(id), [id, onToggle]);
  return (
    <CheckboxRow
      checked={checked}
      onToggle={press}
      disabled={disabled}
      accessibilityLabel={name}
      style={styles.row}
      testID={`bot-handoff-rule-bot-${id}`}
    >
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
    </CheckboxRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingHorizontal: theme.spacing[4],
  },
  name: { flexShrink: 1, color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
