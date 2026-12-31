import { useCallback, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Button } from "@/components/ui/button";
import { dotsRepository } from "../device-store";
import { styles } from "../styles";
import { useBotPause } from "./use-bot-pause";

// "Paused. Resume" above a paused Bot's chat, after CopilotKit/OpenBot's pause banner, MIT; see
// legal/third-party-notices.txt.

function bannerLabel(pause: ReturnType<typeof useBotPause>, t: TFunction): string {
  if (pause.pending) return t("botsPause.resuming");
  if (pause.restOfDay) return t("botsPause.resumeToday");
  if (pause.ends) return t("botsPause.resumeUntil", { time: pause.ends });
  return t("botsPause.resume");
}

/** Draws nothing unless the chat belongs to a Bot that is paused. */
export function BotPausedBanner({ serverId, agentId }: { serverId: string; agentId: string }) {
  const chats = useSyncExternalStore(
    dotsRepository.subscribe,
    () => dotsRepository.getSnapshot().data.chats,
    () => dotsRepository.getSnapshot().data.chats,
  );
  const dotId = chats.find((chat) => chat.agentId === agentId && chat.serverId === serverId)?.dotId;
  return dotId ? <PausedRow dotId={dotId} serverId={serverId} /> : null;
}

function PausedRow({ dotId, serverId }: { dotId: string; serverId: string }) {
  const { t } = useTranslation();
  const chats = dotsRepository.getSnapshot().data.chats;
  const pause = useBotPause(dotId, chats, serverId);
  const resume = useCallback(() => pause.setPaused(false), [pause]);
  if (!pause.paused) return null;
  return (
    <View style={styles.section} testID="bot-paused-banner">
      <Button variant="secondary" size="sm" disabled={pause.pending} onPress={resume}>
        {bannerLabel(pause, t)}
      </Button>
      {pause.failure ? (
        <Text style={styles.error} accessibilityRole="alert">
          {pause.failure}
        </Text>
      ) : null}
    </View>
  );
}
