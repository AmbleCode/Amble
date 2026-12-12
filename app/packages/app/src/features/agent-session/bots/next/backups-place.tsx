// Backups and advanced, in the new Bots layout: the connections note, Backup & restore, Clear chat
// links and the import of computer Spaces, as Bots settings holds them in the current layout. They
// are the same blocks (`settings-blocks.tsx`) over the same owners: the guarded restore that shows
// its plan first, the question before saved chat links are cleared, and the computer's own Spaces
// list. Nothing here is saved without the person pressing the control that owns it.
import { useCallback, useEffect, useMemo, useRef } from "react";
import { ScrollView, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { router } from "expo-router";
import { generateDraftId } from "@/stores/draft-keys";
import { confirmDialog } from "@/utils/confirm-dialog";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { removeChatLinks } from "../composer-draft";
import { dotsRepository } from "../device-store";
import type { DotsData } from "../model";
import { useBotsStrings } from "../kit/strings";
import { BotsRestorePanel } from "../restore";
import { BotsAdvancedRows, BotsConnectionsBlock } from "../settings-blocks";
import { framePageActions } from "./bot-removal";

export interface BackupsPlaceProps {
  data: DotsData;
  hosts: readonly { serverId: string; label: string; available?: boolean }[];
  notify(message: string): void;
  /** Bots settings: the computer's Bots page, where what Bots may use is chosen. */
  showBotsSettings(): void;
  /** Leaves the place before another opens. */
  close(): void;
}

export function BackupsPlace({ data, hosts, notify, showBotsSettings, close }: BackupsPlaceProps) {
  const { t } = useBotsStrings();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const restorePorts = useMemo(
    () => ({
      getSnapshot: dotsRepository.getSnapshot,
      change: dotsRepository.change,
      flush: dotsRepository.flush,
      createId: generateDraftId,
      isCurrent: () => alive.current,
    }),
    [],
  );
  const manage = useCallback(() => {
    const serverId = hosts.find((host) => host.available)?.serverId ?? hosts[0]?.serverId;
    if (!serverId) return;
    close();
    // The computer's Connections page owns the one app list.
    router.push(buildSettingsHostSectionRoute(serverId, "integrations"));
  }, [close, hosts]);
  const choose = useCallback(() => {
    close();
    showBotsSettings();
  }, [close, showBotsSettings]);
  const clearChatLinks = useCallback(async () => {
    const yes = await confirmDialog({
      title: t("Clear Bots chat links?"),
      message: t(
        "This removes all saved conversation links from Bots. Amble conversations and unsent composer drafts remain in History and their existing workspaces.",
      ),
      confirmLabel: t("Clear links"),
      destructive: true,
    });
    if (yes && alive.current)
      dotsRepository.change((current) => removeChatLinks(current, () => true));
  }, [t]);
  const importHostSpaces = useMemo(() => framePageActions(notify).importHostSpaces, [notify]);
  const restoreControls = useMemo(
    () => <BotsRestorePanel ports={restorePorts} confirm={confirmDialog} active />,
    [restorePorts],
  );
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <View style={styles.column} testID="bots-next-backups">
        <BotsConnectionsBlock onManage={manage} onChoose={choose} />
        <BotsAdvancedRows
          hosts={hosts}
          restoreControls={restoreControls}
          hasChats={data.chats.length > 0}
          onClearChatLinks={clearChatLinks}
          importHostSpaces={importHostSpaces}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  fill: { flex: 1, minHeight: 0 },
  content: { padding: theme.spacing[3] },
  column: { width: "100%", gap: theme.spacing[4] },
}));
