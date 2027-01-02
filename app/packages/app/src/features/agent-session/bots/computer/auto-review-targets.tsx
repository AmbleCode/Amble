import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotAutoReviewTargets } from "@getpaseo/protocol/bot-computer";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { styles } from "../styles";
import type { BotAutoReviewPort } from "./autoreview-model";

interface Props {
  port: BotAutoReviewPort;
  active: boolean;
  /** False while auto-review has no model; message checks then go out unchecked. */
  hasModel: boolean;
}

/** What the Owner's second model reviews. Hidden on a host that does not know these choices. */
export function BotAutoReviewTargetSwitches({ port, active, hasModel }: Props) {
  const { t } = useTranslation();
  const [targets, setTargets] = useState<BotAutoReviewTargets | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    if (!active) return;
    const mine = ++generation.current;
    setTargets(null);
    setFailed(false);
    void (async () => {
      try {
        const next = await port.loadTargets();
        if (generation.current === mine) setTargets(next);
      } catch {
        // An older host: the switches stay hidden.
      }
    })();
    return () => {
      generation.current += 1;
    };
  }, [port, active]);

  const save = useCallback(
    async (change: Partial<BotAutoReviewTargets>) => {
      if (!targets) return;
      setBusy(true);
      setFailed(false);
      try {
        setTargets(await port.saveTargets({ ...targets, ...change }));
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [port, targets],
  );
  const setActions = useCallback((actions: boolean) => void save({ actions }), [save]);
  const setNudges = useCallback((nudges: boolean) => void save({ nudges }), [save]);
  const setLooks = useCallback((looks: boolean) => void save({ looks }), [save]);
  const setSources = useCallback((sources: boolean) => void save({ sources }), [save]);

  if (!targets) return null;
  const messages = targets.nudges || targets.looks;
  const rows = [
    { key: "actions", value: targets.actions, change: setActions, disabled: false },
    { key: "nudges", value: targets.nudges, change: setNudges, disabled: false },
    { key: "looks", value: targets.looks, change: setLooks, disabled: false },
    { key: "sources", value: targets.sources, change: setSources, disabled: !messages },
  ] as const;

  return (
    <View testID="auto-review-targets">
      <SettingsCard>
        {rows.map((row) => (
          <SettingsRow
            key={row.key}
            label={t(`botsStanding.autoReview.targets.${row.key}`)}
            hint={t(`botsStanding.autoReview.targets.${row.key}Hint`)}
          >
            <Switch
              value={row.value}
              disabled={busy || row.disabled}
              onValueChange={row.change}
              accessibilityLabel={t(`botsStanding.autoReview.targets.${row.key}`)}
              testID={`auto-review-target-${row.key}`}
            />
          </SettingsRow>
        ))}
      </SettingsCard>
      {messages && !hasModel ? (
        <Text style={styles.warning} testID="auto-review-targets-no-model">
          {t("botsStanding.autoReview.targets.noModel")}
        </Text>
      ) : null}
      {failed ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t("botsStanding.autoReview.targets.saveFailed")}
        </Text>
      ) : null}
    </View>
  );
}
