import { useEffect, useId, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { useAccountListSyncStore } from "./store";
import { syncStorageStatusMessage, useSyncStorageStatusStore } from "./storage-status";
import { useSidebarSyncStatus } from "./sidebar-sync/store";

type Phase = ReturnType<typeof useAccountListSyncStore.getState>["phase"];
function useSettledPhase(phase: Phase): Phase {
  const [shown, setShown] = useState<Phase>(phase === "syncing" ? "checking" : phase);
  useEffect(() => {
    if (phase !== "syncing") {
      setShown(phase);
      return;
    }
    const timer = setTimeout(() => setShown("syncing"), 1000);
    return () => clearTimeout(timer);
  }, [phase]);
  return shown;
}
interface HintProps {
  description: string;
  descriptionId: string;
  announce: boolean;
  status: Phase;
  /** Set when this device could not save its lists. See `syncStorageStatusMessage`. */
  storageWarning: string | null;
}

/**
 * This device could not save its lists. Always announced, because it can appear at any
 * time — including while sync is off or signed out, when nothing else in the row changes.
 */
function StorageWarning({ message }: { message: string }) {
  return (
    <Text
      testID="settings-account-list-sync-storage"
      style={settingsStyles.rowHint}
      accessibilityLiveRegion="polite"
      aria-live="polite"
    >
      {message}
    </Text>
  );
}

/**
 * A named component rather than inline JSX in a prop: the row's hint is rebuilt whenever
 * the status changes, and a stable element type lets the row reuse the subtree instead of
 * remounting it.
 */
function Hint({ description, descriptionId, announce, status, storageWarning }: HintProps) {
  const { t } = useTranslation();
  // A local save failure replaces the status line rather than appearing beside it: the
  // capacity and unavailable copy both say changes are kept, which would contradict a
  // warning that they are not.
  const showStatus =
    status !== "checking" && status !== "signed-out" && status !== "synced" && !storageWarning;
  return (
    <View style={styles.hints}>
      <Text nativeID={descriptionId} style={settingsStyles.rowHint}>
        {description}
      </Text>
      {storageWarning ? <StorageWarning message={storageWarning} /> : null}
      {storageWarning || !showStatus ? null : (
        <Text
          testID="settings-account-list-sync-status"
          style={settingsStyles.rowHint}
          accessibilityLiveRegion={announce ? "polite" : "none"}
          aria-live={announce ? "polite" : "off"}
        >
          {t(`workspaceChrome.settings.general.accountListSync.${status}`)}
        </Text>
      )}
    </View>
  );
}

export function AccountListSyncSetting() {
  const { t } = useTranslation();
  const enabled = useAccountListSyncStore((state) => state.enabled);
  const phase = useSettledPhase(useAccountListSyncStore((state) => state.phase));
  const setEnabled = useAccountListSyncStore((state) => state.setEnabled);
  const storageStatus = useSyncStorageStatusStore((state) => state.status);
  const sidebarStorageFailed = useSidebarSyncStatus((state) => state.storageFailed);
  const sidebarPhase = useSidebarSyncStatus((state) => state.phase);
  const descriptionId = useId();
  const label = t("workspaceChrome.settings.general.accountListSync.label");
  const description = t("workspaceChrome.settings.general.accountListSync.description");
  let status: Phase = phase;
  if (sidebarPhase === "unavailable" && phase !== "capacity") status = "unavailable";
  if (!enabled) status = "disabled";
  const announce =
    status === "disabled" ||
    status === "signed-out" ||
    status === "unavailable" ||
    status === "capacity";
  // Shown whatever the sync state is, including while sync is off or signed out: whether
  // this device can save is independent of whether it is currently exchanging.
  const storageWarning = sidebarStorageFailed
    ? t("workspaceChrome.settings.general.accountListSync.storageFailed")
    : syncStorageStatusMessage(storageStatus, t);
  // Memoized so the row receives a stable hint element across the periodic status poll
  // and the one-second settling delay, instead of a new element every render.
  const hint = useMemo(
    () => (
      <Hint
        description={description}
        descriptionId={descriptionId}
        announce={announce}
        status={status}
        storageWarning={storageWarning}
      />
    ),
    [description, descriptionId, announce, status, storageWarning],
  );
  return (
    <SettingsRow testID="settings-account-list-sync" label={label} hint={hint}>
      <Switch
        value={enabled}
        onValueChange={setEnabled}
        accessibilityLabel={label}
        accessibilityHint={description}
        describedBy={descriptionId}
      />
    </SettingsRow>
  );
}
const styles = StyleSheet.create((theme) => ({ hints: { gap: theme.spacing[2] } }));
