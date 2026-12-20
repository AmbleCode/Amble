// One Bot's tools and skills in Settings > Bots: the existing tool review (per-tool Enabled and Ask
// first, resource reads, waiting actions, receipts, standing permissions, the Slack association) and
// the existing per-Bot skill switches. Both are mounted as they are; nothing here grants anything.
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { dotsRepository } from "../device-store";
import { SharedScreen, type SharedLocation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { useBotsStrings } from "../kit/strings";
import type { Dot, DotsData } from "../model";
import { confirmRoutineRun, frameBotRemoval } from "../next/bot-removal";
import {
  deviceBotOrder,
  deviceRooms,
  seamAgentsOf,
  seamQuestionsOf,
  seamRequestsOf,
} from "../next/host-binding";
import { createNamedBot } from "../next/new-bot";
import { startGroup } from "../next/new-group";
import { SHARED_SCREENS } from "../next/screens";
import { ToolReview } from "../next/tool-review";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost, currentSeamHost } from "../seams/host";
import { useSessionStore } from "@/stores/session-store";

/**
 * The shared skills screen reads through the seams' bound computer. Bots binds it while it is on
 * screen; opened from Settings alone, this binds the page's computer and puts back what was there.
 */
function useSkillsHost(serverId: string, open: boolean): boolean {
  const { t } = useBotsStrings();
  const client = useHostRuntimeClient(serverId);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!open || !client) return;
    const before = currentSeamHost();
    if (before?.serverId === serverId) {
      setReady(true);
      return () => setReady(false);
    }
    const session = () => useSessionStore.getState().sessions[serverId];
    bindSeamHost({
      serverId,
      client,
      agents: () => seamAgentsOf(session()?.agents ?? new Map()),
      questions: () =>
        seamQuestionsOf(session()?.pendingPermissions ?? new Map(), session()?.agents ?? new Map()),
      requests: () =>
        seamRequestsOf(session()?.pendingPermissions ?? new Map(), session()?.agents ?? new Map()),
      botOrder: () => deviceBotOrder(dotsRepository.getSnapshot().data),
      rooms: () => deviceRooms(dotsRepository.getSnapshot().data),
      removeBot: frameBotRemoval(t, () => undefined),
      confirmRoutineRun: confirmRoutineRun(t),
      nameNewBot: createNamedBot,
      startGroup,
    });
    reportSessionChanged();
    setReady(true);
    return () => {
      setReady(false);
      bindSeamHost(before);
      reportSessionChanged();
    };
  }, [client, open, serverId, t]);
  return ready;
}

function Skills({ botId }: { botId: string }) {
  const location = useMemo<SharedLocation>(() => ({ view: "plugins", params: { botId } }), [botId]);
  const Screen = SHARED_SCREENS.plugins;
  if (!Screen) return null;
  return (
    <SharedScreenTheme>
      <View style={styles.body} testID="bot-sheet-skills-body">
        <SharedScreen location={location}>
          <Screen />
        </SharedScreen>
      </View>
    </SharedScreenTheme>
  );
}

export type BotSheetPart = "tools" | "skills";

export function BotToolsAndSkills({
  data,
  dot,
  serverId,
  open,
  setOpen,
}: {
  data: DotsData;
  dot: Dot;
  serverId: string;
  /** The part shown under its row; the sheet keeps it, so a connection's row can open the review. */
  open: BotSheetPart | null;
  setOpen: Dispatch<SetStateAction<BotSheetPart | null>>;
}) {
  const { t } = useBotsStrings();
  const [notice, setNotice] = useState("");
  const tools = useCallback(() => setOpen((now) => (now === "tools" ? null : "tools")), [setOpen]);
  const skills = useCallback(
    () => setOpen((now) => (now === "skills" ? null : "skills")),
    [setOpen],
  );
  const close = useCallback(() => setOpen(null), [setOpen]);
  const skillsReady = useSkillsHost(serverId, open === "skills");
  return (
    <View style={styles.root} testID="bot-sheet-tools-and-skills">
      <SettingsCard>
        <SettingsDetailRow
          label={t("Review each tool")}
          onPress={tools}
          testID="bot-sheet-review-tools"
        />
      </SettingsCard>
      {open === "tools" ? (
        <View style={styles.body}>
          <ToolReview data={data} bot={dot} serverId={serverId} close={close} notify={setNotice} />
          {notice ? (
            <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
              {notice}
            </Text>
          ) : null}
        </View>
      ) : null}
      <SettingsCard>
        <SettingsDetailRow label={t("Skills")} onPress={skills} testID="bot-sheet-skills" />
      </SettingsCard>
      {open === "skills" && skillsReady ? <Skills botId={dot.id} /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2], marginBottom: theme.spacing[4] },
  body: { height: 480 },
}));
