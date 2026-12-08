import { ChordsExtensionSlot, useChordsScope } from "./extensions/index";
import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { BotsPolicyControls } from "./capability-controls";
import type { DotsWorkspaceActions } from "./dot-home";
import { BotLookChooser } from "./bot-look-chooser";
import { resolveBotsSettingsServerId } from "./computer/resolve-computer";
import { BotsHermesSection } from "./hermes";
import { checkpointBotsOf } from "./hermes/checkpoint-bots";
import type { DotsData } from "./model";
import { BotsLayoutPreviewRow } from "./next/preview-setting";
import { BotsAdvancedRows, BotsConnectionsBlock } from "./settings-blocks";
import { useChordsStyles } from "./styles";

export function BotsSettingsContent({
  data,
  actions,
  active,
  onOpenConnections,
  onManageConnections,
  onClearChatLinks,
}: {
  data: DotsData;
  actions: DotsWorkspaceActions;
  active: boolean;
  onOpenConnections?(): void;
  onManageConnections?(): void;
  onClearChatLinks?(): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const selection = useMemo(() => ({}), []);
  const scope = useChordsScope(actions.profileHostId ?? null, selection, active);
  const showAdvanced = Boolean(
    onClearChatLinks || actions.importHostSpaces || actions.renderRestoreControls,
  );
  // The selected Bot names its computer before any chat exists. Import preview only needs a
  // reachable owner computer, so the fallbacks keep it available on a fresh Bots page.
  const hermesServerId = useMemo(
    () => resolveBotsSettingsServerId(data, actions.profileHostId, actions.hosts),
    [actions.hosts, actions.profileHostId, data],
  );
  const checkpointBots = useMemo(
    () => checkpointBotsOf({ chats: data.chats, dots: data.dots }, hermesServerId),
    [data.chats, data.dots, hermesServerId],
  );
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        {t("Defaults for all bots")}
      </Text>
      <BotsPolicyControls data={data} actions={actions} />
      {actions.renderRuntimeControls?.()}
      <BotLookChooser />
      {hermesServerId ? (
        <BotsHermesSection serverId={hermesServerId} bots={checkpointBots} />
      ) : null}
      <BotsConnectionsBlock onManage={onManageConnections} onChoose={onOpenConnections} />
      <ChordsExtensionSlot {...scope} visible={scope.visible && active} slot="settings" />
      {showAdvanced && (
        <SettingsDisclosureRow
          title={t("Advanced")}
          description={t("Backup, chat links and computer Spaces")}
          testID="chords-settings-advanced"
        >
          <View style={styles.section}>
            <BotsLayoutPreviewRow />
            <BotsAdvancedRows
              hosts={actions.hosts}
              restoreControls={actions.renderRestoreControls?.(active)}
              hasChats={data.chats.length > 0}
              onClearChatLinks={onClearChatLinks}
              importHostSpaces={actions.importHostSpaces}
            />
          </View>
        </SettingsDisclosureRow>
      )}
    </>
  );
}
