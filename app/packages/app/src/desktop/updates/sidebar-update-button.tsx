import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Download from "lucide-react-native/icons/download";
import { StyleSheet } from "react-native-unistyles";
import { AmbleLogo } from "@/features/navigation/branding";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { openChangelog } from "@/changelog";
import { getIsElectron } from "@/constants/platform";
import { formatVersionWithPrefix } from "@/desktop/updates/desktop-updates";
import { useDesktopAppUpdater } from "@/desktop/updates/use-desktop-app-updater";
import {
  confirmSidebarUpdateInstall,
  resolveSidebarUpdateButtonState,
} from "@/desktop/updates/sidebar-update-button-state";
import { UpdateProgressWheel } from "@/desktop/updates/update-progress-wheel";
import { settingsStyles } from "@/styles/settings";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// Matches ICON_SIZE.xs; the theme module is not imported so this stays light for tests.
const PROGRESS_WHEEL_SIZE = 12;

/**
 * Update notification button for the left-sidebar footer.
 *
 * Renders beside Settings (see `SidebarFooter` in
 * `packages/app/src/components/left-sidebar.tsx`) and appears only when an app
 * update needs attention. Desktop/Electron-only: returns null everywhere else,
 * so the footer layout is unchanged when absent.
 *
 * The app-level updater owns checks and the automatic-download preference.
 * Automatic mode installs a ready update itself; Notify waits for the person to
 * pick "Install & restart" in the sheet.
 */
export function SidebarUpdateButton({ showLabel = true }: { showLabel?: boolean }) {
  const { t } = useTranslation();
  const {
    isDesktopApp,
    status,
    statusText,
    availableUpdate,
    downloadProgress,
    errorMessage,
    isInstalling,
    checkForUpdates,
    installUpdate,
    isWaitingForAgents,
  } = useDesktopAppUpdater();
  const downloadPercent = downloadProgress ? Math.floor(downloadProgress.percent) : null;
  const [sheetOpen, setSheetOpen] = useState(false);
  const openSheet = useCallback(() => setSheetOpen(true), []);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  const handleInstall = useCallback(() => {
    setSheetOpen(false);
    void confirmSidebarUpdateInstall(() => installUpdate({ now: isWaitingForAgents }));
  }, [installUpdate, isWaitingForAgents]);

  const handleRetry = useCallback(() => {
    void checkForUpdates();
  }, [checkForUpdates]);

  const header = useMemo<SheetHeader>(
    () => ({
      title:
        status === "error"
          ? t("desktop.updates.callout.failedTitle")
          : t("desktop.updates.callout.availableTitle"),
    }),
    [status, t],
  );

  const buttonState = resolveSidebarUpdateButtonState({
    isDesktopApp: getIsElectron() && isDesktopApp,
    status,
    isInstalling,
  });

  const latestVersion = availableUpdate?.latestVersion ?? null;
  const versionLabel = latestVersion ? formatVersionWithPrefix(latestVersion) : null;
  const isDownloading = isInstalling && downloadPercent !== null && downloadPercent < 100;
  const accessibilityLabel = useMemo(() => {
    if (isDownloading && downloadPercent !== null) {
      return t("desktop.updates.status.downloadingWithPercent", { percent: downloadPercent });
    }
    if ((status === "pending" || status === "available") && versionLabel) {
      return t("settings.about.updates.updateTo", { version: versionLabel });
    }
    if (status === "pending" || status === "available") {
      return t("settings.about.updates.update");
    }
    return statusText;
  }, [downloadPercent, isDownloading, status, statusText, t, versionLabel]);

  const buttonLabel = useMemo(() => {
    if (isDownloading) return `${downloadPercent}%`;
    if (isInstalling) return t("desktop.updates.callout.installingAction");
    if (status === "installed") return t("common.actions.restart");
    return t("settings.about.updates.update");
  }, [downloadPercent, isDownloading, isInstalling, status, t]);

  const sheetDescription = useMemo(() => {
    if (isWaitingForAgents) return t("updateWhenIdle.waiting");
    if (isDownloading && downloadPercent !== null) {
      return t("desktop.updates.status.downloadingWithPercent", { percent: downloadPercent });
    }
    if (status === "installing" || isInstalling) {
      return t("desktop.updates.callout.installingDescription");
    }
    if (status === "error") {
      return errorMessage ?? t("desktop.updates.callout.genericError");
    }
    if (status === "installed") {
      return t("desktop.updates.status.installed");
    }
    if (status === "pending")
      return versionLabel
        ? t("settings.about.updates.updateTo", { version: versionLabel })
        : t("desktop.updates.callout.availableTitle");
    if (versionLabel) {
      return t("desktop.updates.callout.versionReady", { version: versionLabel });
    }
    return t("desktop.updates.callout.newVersionReady");
  }, [
    downloadPercent,
    errorMessage,
    isDownloading,
    isInstalling,
    isWaitingForAgents,
    status,
    t,
    versionLabel,
  ]);

  const canInstall = availableUpdate !== null && !isInstalling;
  const indicatorIcon = useMemo(
    () =>
      isDownloading && downloadPercent !== null ? (
        <UpdateProgressWheel
          percent={downloadPercent}
          size={PROGRESS_WHEEL_SIZE}
          testID="sidebar-update-progress-wheel"
        />
      ) : (
        Download
      ),
    [downloadPercent, isDownloading],
  );

  return (
    <>
      {buttonState.visible ? (
        <Tooltip delayDuration={250}>
          <TooltipTrigger asChild>
            <Button
              variant="default"
              size="sm"
              leftIcon={indicatorIcon}
              loading={buttonState.loading && !isDownloading}
              disabled={buttonState.disabled && !isDownloading}
              onPress={openSheet}
              testID="sidebar-update-button"
              accessibilityLabel={accessibilityLabel}
              style={styles.updateButton}
            >
              {showLabel ? buttonLabel : null}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" align="end">
            <Text style={styles.tooltipText}>{accessibilityLabel}</Text>
          </TooltipContent>
        </Tooltip>
      ) : null}
      <AdaptiveModalSheet
        visible={sheetOpen}
        onClose={closeSheet}
        header={header}
        testID="sidebar-update-sheet"
        snapPoints={UPDATE_SHEET_SNAP_POINTS}
        desktopMaxWidth={440}
      >
        <View style={styles.sheetBody}>
          <View style={styles.updateSummary}>
            <View style={styles.updateIcon}>
              <AmbleLogo size={32} color="#ffffff" />
            </View>
            <Text style={styles.updateDescription}>{sheetDescription}</Text>
          </View>
          {buttonState.mode !== "installing" && buttonState.mode !== "installed" ? (
            <View style={styles.restartNote}>
              <Text style={settingsStyles.rowHint}>
                {t("desktop.updates.callout.restartWarning")}
              </Text>
            </View>
          ) : null}
          <View style={styles.sheetActions}>
            <View style={styles.sheetPrimaryActions}>
              {status === "error" && !canInstall ? (
                <Button
                  variant="default"
                  size="sm"
                  onPress={handleRetry}
                  testID="sidebar-update-retry"
                  style={styles.primaryAction}
                >
                  {t("common.actions.retry")}
                </Button>
              ) : (
                <Button
                  variant="default"
                  size="sm"
                  onPress={handleInstall}
                  disabled={!canInstall}
                  testID="sidebar-update-install"
                  style={styles.primaryAction}
                >
                  {t(sheetInstallLabelKey(isInstalling, isWaitingForAgents))}
                </Button>
              )}
            </View>
            <Button variant="ghost" size="sm" onPress={openChangelog}>
              {t("desktop.updates.callout.whatsNew")}
            </Button>
          </View>
        </View>
      </AdaptiveModalSheet>
    </>
  );
}

function sheetInstallLabelKey(isInstalling: boolean, isWaitingForAgents: boolean) {
  if (isInstalling) return "desktop.updates.callout.installingAction";
  if (isWaitingForAgents) return "updateWhenIdle.updateNow";
  return "desktop.updates.callout.installAndRestart";
}

const UPDATE_SHEET_SNAP_POINTS = ["50%", "85%"];

const styles = StyleSheet.create((theme) => ({
  updateButton: {
    flexShrink: 0,
    minWidth: 0,
  },
  sheetBody: {
    gap: theme.spacing[4],
    paddingBottom: theme.spacing[2],
  },
  tooltipText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  updateSummary: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  updateIcon: {
    width: 48,
    height: 48,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
  },
  updateDescription: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  restartNote: {
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
  },
  sheetActions: {
    gap: theme.spacing[1],
    paddingTop: theme.spacing[1],
  },
  sheetPrimaryActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  primaryAction: {
    flex: 1,
  },
}));
