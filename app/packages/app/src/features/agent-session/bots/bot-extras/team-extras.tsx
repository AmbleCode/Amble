import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import type { BotsProject, DotsData } from "../model";
import { ballChoiceId, ORB_PALETTES, type BallColors } from "../pets/look/bot-look";
import { GradientBall } from "../pets/look/gradient-ball";
import { BOT_FILE_MAX_BYTES, teamFile } from "./bot-file";
import { styles, TextBox } from "./fields";
import { botExtrasStore, useBotExtras } from "./store";
import { teamColors } from "./team-logo";

/** A team's shared instructions, its ball and its file. None of them grants anything. */
export function TeamExtras({
  project,
  data,
  active,
}: {
  project: BotsProject;
  data: DotsData;
  active: boolean;
}) {
  const { t } = useTranslation();
  const extras = useBotExtras();
  const [error, setError] = useState("");
  // The box reads its text once, so it waits for the saved text.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void botExtrasStore.whenReady().then(() => setReady(true));
  }, []);
  const saved = extras.teamInstructions[project.id] ?? "";
  const failed = useCallback(() => setError(t("botExtras.saveFailed")), [t]);
  const write = useCallback(
    (text: string) => {
      botExtrasStore
        .change((current) => ({
          ...current,
          teamInstructions: { ...current.teamInstructions, [project.id]: text.slice(0, 8000) },
        }))
        .then(() => setError(""), failed);
    },
    [project.id, failed],
  );
  const pick = useCallback(
    (colors: BallColors) => {
      botExtrasStore
        .change((current) => ({
          ...current,
          teamColors: { ...current.teamColors, [project.id]: ballChoiceId(colors) },
        }))
        .catch(failed);
    },
    [project.id, failed],
  );
  const share = useCallback(() => {
    const file = teamFile(data, botExtrasStore.getSnapshot(), project.id);
    if (!file) return;
    const name = project.name
      .replace(/[^\p{L}\p{N} -]/gu, "")
      .trim()
      .replace(/\s+/g, "-");
    saveFileToDevice(new TextEncoder().encode(file), `${name.slice(0, 60) || "team"}.team.json`, {
      isActive: () => true,
      maximumBytes: BOT_FILE_MAX_BYTES,
      fallbackName: "team.team.json",
      mimeType: "application/json",
    }).catch(failed);
  }, [data, project, failed]);
  const chosen = ballChoiceId(teamColors(extras, project.id));
  return (
    <SettingsSection title={t("botExtras.team.title")}>
      <View style={styles.body} testID="bot-team-extras">
        {ready && (
          <TextBox
            key={project.id}
            label={t("botExtras.team.instructions")}
            value={saved}
            onChange={write}
            placeholder={t("botExtras.team.instructionsHint")}
            multiline
            testID="bot-team-instructions"
          />
        )}
        <Text style={styles.label}>{t("botExtras.team.ball")}</Text>
        <View style={styles.actions}>
          {ORB_PALETTES.map((colors, index) => (
            <Swatch
              key={colors.join()}
              colors={colors}
              label={t("botExtras.team.ballChoice", { number: index + 1 })}
              selected={chosen === ballChoiceId(colors)}
              disabled={!active}
              pick={pick}
            />
          ))}
        </View>
        <View style={styles.actions}>
          <Button
            size="sm"
            variant="outline"
            onPress={share}
            disabled={project.dotIds.length === 0}
            testID="bot-team-export"
          >
            {t("botExtras.team.export")}
          </Button>
        </View>
        <Text style={styles.note}>{t("botExtras.team.exportHint")}</Text>
        {!!error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
      </View>
    </SettingsSection>
  );
}

function Swatch({
  colors,
  label,
  selected,
  disabled,
  pick,
}: {
  colors: BallColors;
  label: string;
  selected: boolean;
  disabled: boolean;
  pick(colors: BallColors): void;
}) {
  const press = useCallback(() => pick(colors), [pick, colors]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-selected={selected}
      disabled={disabled}
      onPress={press}
      style={selected ? swatch.chosen : swatch.plain}
    >
      <GradientBall colors={colors} size={24} still />
    </PressHighlight>
  );
}

const swatch = StyleSheet.create((theme) => ({
  plain: {
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[2],
    borderColor: "transparent",
  },
  chosen: {
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[2],
    borderColor: theme.colors.foregroundMuted,
  },
}));
