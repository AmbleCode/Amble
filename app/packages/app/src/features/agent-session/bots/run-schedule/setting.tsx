import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { SongRunSchedule } from "@getpaseo/protocol/song-creation";
import { Button } from "@/components/ui/button";
import { useHostFeature } from "@/runtime/host-features";
import { RunScheduleField } from "./field";
import { runScheduleProblem } from "./model";
import { rememberBotRunSchedule, useBotRunSchedule } from "./use-run-schedule";

const ignore = () => undefined;

/** Edit Bot: how often this Bot's new chats run on their own. */
export function BotRunScheduleSetting({ dotId, serverId }: { dotId: string; serverId: string }) {
  const { t } = useTranslation();
  const supported = useHostFeature(serverId, "songChatCreation") === true;
  const saved = useBotRunSchedule(supported ? dotId : undefined, serverId);
  // What the person is editing, which may not be savable yet.
  const [edit, setEdit] = useState<{ dotId: string; value: SongRunSchedule } | null>(null);
  const change = useCallback(
    (value: SongRunSchedule) => {
      setEdit({ dotId, value });
      if (!runScheduleProblem(value)) void rememberBotRunSchedule(dotId, value).catch(ignore);
    },
    [dotId],
  );
  // Only a computer that creates the choice is offered one.
  if (!supported) return null;
  if (saved.failed)
    return (
      <View style={styles.stack} testID="bot-run-schedule-setting">
        <Text accessibilityRole="alert" style={styles.note}>
          {`${t("This Bot's saved schedule could not be read from this computer.")} (SONG_RUN_SCHEDULE_UNAVAILABLE)`}
        </Text>
        <Button variant="outline" size="sm" onPress={saved.retry}>
          {t("Retry")}
        </Button>
      </View>
    );
  const value = edit?.dotId === dotId ? edit.value : saved.value;
  if (!value) return <Text style={styles.note}>{t("Loading...")}</Text>;
  return (
    <View style={styles.stack} testID="bot-run-schedule-setting">
      <RunScheduleField value={value} onChange={change} onProblemChange={ignore} />
      <Text style={styles.note}>{t("Applies to new chats of this Bot.")}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[2] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
