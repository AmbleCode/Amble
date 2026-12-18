// Backup & restore, Clear chat links and the import of computer Spaces, in Settings > Bots. They are
// the same blocks (`settings-blocks.tsx`) over the same owners: the guarded restore that shows its
// plan first, the question before saved chat links are cleared, and the computer's own Spaces list.
// Nothing here is saved without the person pressing the control that owns it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { generateDraftId } from "@/stores/draft-keys";
import { confirmDialog } from "@/utils/confirm-dialog";
import { removeChatLinks } from "../composer-draft";
import { dotsRepository } from "../device-store";
import { useBotsStrings } from "../kit/strings";
import type { DotsData } from "../model";
import { framePageActions } from "../next/bot-removal";
import { BotsRestorePanel } from "../restore";
import { BotsAdvancedRows } from "../settings-blocks";

export interface BotsAdvancedSectionProps {
  data: DotsData;
  hosts: readonly { serverId: string; label: string; available?: boolean }[];
}

export function BotsAdvancedSection({ data, hosts }: BotsAdvancedSectionProps) {
  const { t } = useTranslation();
  const bots = useBotsStrings();
  const [notice, setNotice] = useState("");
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
  const confirmText = bots.t;
  const clearChatLinks = useCallback(async () => {
    const yes = await confirmDialog({
      title: confirmText("Clear Bots chat links?"),
      message: confirmText(
        "This removes all saved conversation links from Bots. Amble conversations and unsent composer drafts remain in History and their existing workspaces.",
      ),
      confirmLabel: confirmText("Clear links"),
      destructive: true,
    });
    if (yes && alive.current)
      dotsRepository.change((current) => removeChatLinks(current, () => true));
  }, [confirmText]);
  const importHostSpaces = useMemo(() => framePageActions(setNotice).importHostSpaces, []);
  const restoreControls = useMemo(
    () => <BotsRestorePanel ports={restorePorts} confirm={confirmDialog} active />,
    [restorePorts],
  );
  return (
    <SettingsSection title={t("Advanced")} testID="bots-settings-advanced">
      <SettingsCard>
        <View style={styles.block}>
          <BotsAdvancedRows
            hosts={hosts}
            restoreControls={restoreControls}
            hasChats={data.chats.length > 0}
            onClearChatLinks={clearChatLinks}
            importHostSpaces={importHostSpaces}
          />
          {notice ? (
            <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
              {notice}
            </Text>
          ) : null}
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { padding: theme.spacing[4], gap: theme.spacing[4] },
}));
