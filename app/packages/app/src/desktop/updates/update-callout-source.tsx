// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import Gift from "lucide-react-native/icons/gift";
import { type ReactNode, useEffect, useRef } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import {
  type SidebarCalloutAction,
  SidebarCalloutDescriptionText,
} from "@/components/sidebar-callout";
import { ProgressBar } from "@/components/ui/progress-bar";
import { useSidebarCallouts } from "@/contexts/sidebar-callout-context";
import {
  resolveUpdateCalloutDescriptor,
  type UpdateCalloutActionDescriptor,
  type UpdateCalloutBody,
} from "@/desktop/updates/resolve-update-callout";
import {
  setDesktopUpdateAgentHold,
  useDesktopAppUpdater,
} from "@/desktop/updates/use-desktop-app-updater";
import {
  useLocalUpdateHold,
  useWaitingInstall,
} from "@/features/host-presence/update-when-idle/hold";
import { useStableEvent } from "@/hooks/use-stable-event";
import { openChangelog } from "@/changelog";

const CHECK_INTERVAL_MS = 30 * 60 * 1000;

function renderBody(body: UpdateCalloutBody, t: ReturnType<typeof useTranslation>["t"]): ReactNode {
  if (body.kind === "downloading") {
    return (
      <UpdateDownloadingDescription
        versionLabel={body.versionLabel ?? undefined}
        percent={body.percent}
        t={t}
      />
    );
  }
  if (body.kind === "waiting") return t("updateWhenIdle.waiting");
  if (body.kind === "installing") return t("desktop.updates.callout.installingDescription");
  if (body.kind === "error") return body.message;
  return (
    <UpdateAvailableDescription
      versionLabel={body.versionLabel ?? undefined}
      readyToInstall={body.readyToInstall !== false}
      t={t}
    />
  );
}

function materializeActions(
  actions: readonly UpdateCalloutActionDescriptor[],
  handlers: Record<UpdateCalloutActionDescriptor["role"], () => void>,
): SidebarCalloutAction[] {
  return actions.map((action) => ({
    label: action.label,
    onPress: handlers[action.role],
    variant: action.variant,
    disabled: action.disabled,
  }));
}

export function UpdateCalloutSource() {
  const { t } = useTranslation();
  const callouts = useSidebarCallouts();
  const { theme } = useUnistyles();
  const {
    isDesktopApp,
    updateMode,
    isLoadingSettings,
    status,
    availableUpdate,
    downloadProgress,
    errorMessage,
    checkForUpdates,
    installUpdate,
    isInstalling,
    isWaitingForAgents,
    cancelWaitingInstall,
  } = useDesktopAppUpdater();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoInstallAttemptedVersionRef = useRef<string | null>(null);

  const install = useStableEvent(() => {
    void installUpdate();
  });
  const installNow = useStableEvent(() => {
    void installUpdate({ now: true });
  });

  const { hold, setting } = useLocalUpdateHold(isDesktopApp);
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const settingWasOnRef = useRef(false);
  // Registered before the automatic-install effect below, which must already see it.
  useEffect(() => {
    setDesktopUpdateAgentHold(() => holdRef.current);
    return () => setDesktopUpdateAgentHold(null);
  }, []);
  useWaitingInstall({
    waiting: isDesktopApp && isWaitingForAgents && status === "available" && !isInstalling,
    hold,
    setting,
    wasOn: settingWasOnRef,
    install: installNow,
    cancel: cancelWaitingInstall,
  });
  const retry = useStableEvent(() => {
    void checkForUpdates();
  });
  useEffect(() => {
    if (!isDesktopApp || isLoadingSettings || updateMode === "off") return;

    void checkForUpdates({ intent: "automatic", silent: true });

    intervalRef.current = setInterval(() => {
      void checkForUpdates({ intent: "automatic", silent: true });
    }, CHECK_INTERVAL_MS);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isDesktopApp, isLoadingSettings, updateMode, checkForUpdates]);

  // Auto mode updates without waiting for a click. The attempted-version guard
  // stops a failed installer from retrying in a loop; switching modes or
  // restarting the app allows a fresh attempt.
  useEffect(() => {
    if (!isDesktopApp || isLoadingSettings || updateMode !== "automatic") {
      autoInstallAttemptedVersionRef.current = null;
      return;
    }
    if (status !== "available" || isInstalling) return;
    if (availableUpdate?.readyToInstall !== true) return;
    const version = availableUpdate.latestVersion ?? "unknown";
    if (autoInstallAttemptedVersionRef.current === version) return;
    autoInstallAttemptedVersionRef.current = version;
    void installUpdate();
  }, [
    availableUpdate,
    installUpdate,
    isDesktopApp,
    isLoadingSettings,
    isInstalling,
    status,
    updateMode,
  ]);

  useEffect(() => {
    const descriptor = resolveUpdateCalloutDescriptor({
      isDesktopApp,
      status,
      isInstalling,
      availableUpdate,
      downloadProgress,
      errorMessage,
      isWaitingForAgents,
    });
    if (!descriptor) return;

    return callouts.show({
      id: descriptor.id,
      dismissalKey: descriptor.dismissalKey,
      priority: descriptor.priority,
      title: descriptor.title,
      description: renderBody(descriptor.body, t),
      icon: descriptor.showGiftIcon ? (
        <Gift size={theme.iconSize.sm} color={theme.colors.foregroundMuted} />
      ) : undefined,
      variant: descriptor.variant,
      actions: materializeActions(descriptor.actions, {
        changelog: openChangelog,
        install,
        retry,
        cancel: cancelWaitingInstall,
        installNow,
      }),
      testID: descriptor.testID,
    });
  }, [
    availableUpdate,
    callouts,
    downloadProgress,
    errorMessage,
    install,
    installNow,
    cancelWaitingInstall,
    isDesktopApp,
    isInstalling,
    isWaitingForAgents,
    retry,
    status,
    theme.colors.foregroundMuted,
    theme.iconSize.sm,
    t,
  ]);

  return null;
}

function formatAvailableSummary(
  t: ReturnType<typeof useTranslation>["t"],
  versionLabel: string | undefined,
  readyToInstall: boolean,
): string {
  if (readyToInstall) {
    return versionLabel
      ? t("desktop.updates.callout.versionReady", { version: versionLabel })
      : t("desktop.updates.callout.newVersionReady");
  }
  return versionLabel
    ? t("desktop.updates.callout.versionAvailable", { version: versionLabel })
    : t("desktop.updates.callout.newVersionAvailable");
}

function UpdateAvailableDescription({
  versionLabel,
  readyToInstall,
  t,
}: {
  versionLabel?: string;
  readyToInstall: boolean;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const summary = formatAvailableSummary(t, versionLabel, readyToInstall);

  return (
    <>
      <SidebarCalloutDescriptionText>{summary}</SidebarCalloutDescriptionText>
      <SidebarCalloutDescriptionText>
        {t("desktop.updates.callout.restartWarning")}
      </SidebarCalloutDescriptionText>
    </>
  );
}

function UpdateDownloadingDescription({
  versionLabel,
  percent,
  t,
}: {
  versionLabel?: string;
  percent: number;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const clampedPercent = Math.max(0, Math.min(100, percent));
  return (
    <View style={styles.progressContainer}>
      <SidebarCalloutDescriptionText>
        {versionLabel
          ? t("desktop.updates.callout.downloadingVersionDescription", {
              version: versionLabel,
              percent: clampedPercent,
            })
          : t("desktop.updates.callout.downloadingDescription", { percent: clampedPercent })}
      </SidebarCalloutDescriptionText>
      <ProgressBar percent={clampedPercent} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  progressContainer: {
    gap: theme.spacing[2],
  },
}));
