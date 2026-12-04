import { ChordsExtensionSlot, useChordsScope } from "./extensions/index";
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { BotsPolicyControls } from "./capability-controls";
import type { DotsWorkspaceActions } from "./dot-home";
import { BotLookChooser } from "./bot-look-chooser";
import { resolveBotsSettingsServerId } from "./computer/resolve-computer";
import { BotsHermesSection } from "./hermes";
import type { DotsData } from "./model";
import { BotsLayoutPreviewRow } from "./next/preview-setting";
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
  const [hostId, setHostId] = useState("");
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const display = useMemo(
    () => ({
      label:
        actions.hosts?.find((host) => host.serverId === hostId)?.label || t("Choose a computer"),
    }),
    [actions.hosts, hostId, t],
  );
  const options = useMemo(
    () =>
      (actions.hosts ?? [])
        .filter((host) => host.available)
        .map((host) => ({ id: host.serverId, value: host.serverId, label: host.label })),
    [actions.hosts],
  );
  const importSpaces = useCallback(async () => {
    setImporting(true);
    try {
      await actions.importHostSpaces!(hostId);
      setNotice(
        t(
          "Computer Space links imported. Open a Space and refresh its pages to copy them to this device.",
        ),
      );
    } catch {
      setNotice(
        t(
          "Could not import computer Spaces. Existing device data is unchanged. DOTS_HOST_READ_FAILED",
        ),
      );
    } finally {
      setImporting(false);
    }
  }, [actions, hostId, t]);
  const showAdvanced = Boolean(
    onClearChatLinks || actions.importHostSpaces || actions.renderRestoreControls,
  );
  // The selected Bot names its computer before any chat exists. Import preview only needs a
  // reachable owner computer, so the fallbacks keep it available on a fresh Bots page.
  const hermesServerId = useMemo(
    () => resolveBotsSettingsServerId(data, actions.profileHostId, actions.hosts),
    [actions.hosts, actions.profileHostId, data],
  );
  const checkpointBots = useMemo(() => {
    if (!hermesServerId) return [];
    const latest = new Map<string, { agentId: string; name: string; createdAt: number }>();
    for (const chat of data.chats) {
      if (!chat.agentId || chat.serverId !== hermesServerId) continue;
      const current = latest.get(chat.dotId);
      if (current && current.createdAt >= chat.createdAt) continue;
      latest.set(chat.dotId, {
        agentId: chat.agentId,
        name: data.dots.find((dot) => dot.id === chat.dotId)?.name ?? chat.title,
        createdAt: chat.createdAt,
      });
    }
    return [...latest.values()].map(({ agentId, name }) => ({ agentId, name }));
  }, [data.chats, data.dots, hermesServerId]);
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
      <Text accessibilityRole="header" style={styles.title}>
        {t("Connections")}
      </Text>
      <View style={styles.section} testID="song-settings-connections">
        <Text style={styles.muted}>
          {t(
            "Bots use the connections set up on the computer they run on. Manage them there, then choose what Bots may use.",
          )}
        </Text>
        {onManageConnections && (
          <Button variant="outline" onPress={onManageConnections}>
            {t("Manage connections")}
          </Button>
        )}
        {onOpenConnections && (
          <Button variant="outline" onPress={onOpenConnections}>
            {t("Choose what Bots can use")}
          </Button>
        )}
      </View>
      <ChordsExtensionSlot {...scope} visible={scope.visible && active} slot="settings" />
      {showAdvanced && (
        <SettingsDisclosureRow
          title={t("Advanced")}
          description={t("Backup, chat links and computer Spaces")}
          testID="chords-settings-advanced"
        >
          <View style={styles.section}>
            <BotsLayoutPreviewRow />
            {actions.renderRestoreControls && (
              <SettingsDisclosureRow title={t("Backup & restore")} testID="chords-settings-backup">
                {actions.renderRestoreControls(active)}
              </SettingsDisclosureRow>
            )}
            {onClearChatLinks && data.chats.length > 0 && (
              <Button
                variant="outline"
                onPress={onClearChatLinks}
                testID="song-settings-clear-links"
              >
                {t("Clear chat links…")}
              </Button>
            )}
            {actions.importHostSpaces && (
              <>
                <SelectField
                  label={t("Computer Spaces")}
                  value={hostId}
                  selectedDisplay={display}
                  placeholder={t("Choose a computer")}
                  emptyText={t("No computers with Bots page support")}
                  options={options}
                  onChange={setHostId}
                />
                <Button variant="outline" disabled={!hostId || importing} onPress={importSpaces}>
                  {importing ? t("Importing…") : t("Import computer Spaces")}
                </Button>
                {!!notice && (
                  <Text accessibilityLiveRegion="polite" style={styles.muted}>
                    {notice}
                  </Text>
                )}
              </>
            )}
          </View>
        </SettingsDisclosureRow>
      )}
    </>
  );
}
