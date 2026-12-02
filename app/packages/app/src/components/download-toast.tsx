// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View, type PressableStateCallbackType } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ArrowDownToLine, Check, X, XCircle } from "lucide-react-native";
import { useDownloadStore, formatSpeed, formatEta, type Download } from "@/stores/download-store";
import { shouldAutoDismissDownload } from "@/stores/download-toast-policy";
import { getElectronHost } from "@/desktop/electron/host";
import { isWeb } from "@/constants/platform";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import { getOverlayRoot, OVERLAY_Z } from "@/lib/overlay-root";

const AUTO_DISMISS_DELAY = 3000;
const ThemedSpinner = withUnistyles(LoadingSpinner);
const ThemedCheck = withUnistyles(Check);
const ThemedArrow = withUnistyles(ArrowDownToLine);
const ThemedError = withUnistyles(XCircle);
const ThemedClose = withUnistyles(X);
const foreground = (theme: Theme) => ({ color: theme.colors.foreground });
const mutedIcon = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.lg,
});
const successIcon = (theme: Theme) => ({ color: theme.colors.primary, size: theme.iconSize.lg });
const errorIcon = (theme: Theme) => ({ color: theme.colors.destructive, size: theme.iconSize.lg });
const closeIcon = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
});

function getDownloadStatusText(download: Download, t: TFunction): string {
  if (download.status === "downloading") {
    if (download.progress) {
      return `${Math.round(download.progress.percent * 100)}% · ${formatSpeed(
        download.progress.speed,
      )} · ${formatEta(download.progress.eta)}`;
    }
    return t("common.states.starting");
  }
  if (download.status === "cancelled") return t("downloads.cancelled");
  if (download.status === "complete")
    return download.nativeFile && !isWeb
      ? t("downloads.readyToShare", { defaultValue: "Ready to save or share" })
      : t("common.states.downloadComplete");
  if (download.status === "handed-off") return t("downloads.browserStarted");
  return download.message ?? t("common.states.downloadFailed");
}

function DownloadIcon({ status }: Pick<Download, "status">) {
  switch (status) {
    case "downloading":
      return <ThemedSpinner size="small" uniProps={foreground} />;
    case "complete":
      return <ThemedCheck uniProps={successIcon} />;
    case "handed-off":
      return <ThemedArrow uniProps={mutedIcon} />;
    case "error":
      return <ThemedError uniProps={errorIcon} />;
    case "cancelled":
      return <ThemedClose uniProps={mutedIcon} />;
    default:
      return null;
  }
}

function FileActions({
  download,
  size,
  onOpen,
  onReveal,
}: {
  download: Download;
  size: "sm" | "md";
  onOpen: () => void;
  onReveal: () => void;
}) {
  const { t } = useTranslation();
  const pending = download.fileAction?.status === "pending";
  return (
    <View style={styles.actions}>
      <Button
        size={size}
        onPress={onOpen}
        disabled={pending}
        loading={pending && download.fileAction?.action === "open"}
      >
        {t("downloads.open", { defaultValue: "Open" })}
      </Button>
      <Button
        variant="outline"
        size={size}
        onPress={onReveal}
        disabled={pending}
        loading={pending && download.fileAction?.action === "reveal"}
      >
        {t("downloads.showInFolder", { defaultValue: "Show in folder" })}
      </Button>
    </View>
  );
}

function canUseDesktopFileActions(download: Download): boolean {
  return (
    isWeb &&
    download.status === "complete" &&
    Boolean(download.localFileId) &&
    typeof getElectronHost()?.fileDownloadActions === "function"
  );
}

function canShareNativeFile(download: Download): boolean {
  return !isWeb && download.status === "complete" && Boolean(download.nativeFile);
}

export function DownloadToast() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const compact = useIsCompactFormFactor();
  const downloads = useDownloadStore((state) => state.downloads);
  const activeDownloadId = useDownloadStore((state) => state.activeDownloadId);
  const cancelDownload = useDownloadStore((state) => state.cancelDownload);
  const dismissDownload = useDownloadStore((state) => state.dismissDownload);
  const runFileAction = useDownloadStore((state) => state.runFileAction);

  const activeDownload = activeDownloadId ? downloads.get(activeDownloadId) : null;
  const status = activeDownload?.status;

  useEffect(() => {
    if (!activeDownloadId || !status || !shouldAutoDismissDownload({ status })) return;
    const timeout = setTimeout(() => dismissDownload(activeDownloadId), AUTO_DISMISS_DELAY);
    return () => clearTimeout(timeout);
  }, [activeDownloadId, status, dismissDownload]);

  const handleDismiss = useCallback(() => {
    if (activeDownload) {
      dismissDownload(activeDownload.id);
    }
  }, [activeDownload, dismissDownload]);

  const handleCancel = useCallback(() => {
    if (activeDownload) cancelDownload(activeDownload.id);
  }, [activeDownload, cancelDownload]);

  const handleOpen = useCallback(() => {
    if (activeDownloadId) void runFileAction(activeDownloadId, "open");
  }, [activeDownloadId, runFileAction]);
  const handleReveal = useCallback(() => {
    if (activeDownloadId) void runFileAction(activeDownloadId, "reveal");
  }, [activeDownloadId, runFileAction]);
  const handleShare = useCallback(() => {
    if (activeDownloadId) void runFileAction(activeDownloadId, "share");
  }, [activeDownloadId, runFileAction]);

  if (!activeDownload) {
    return null;
  }
  const canUseFileActions = canUseDesktopFileActions(activeDownload);
  const canShare = canShareNativeFile(activeDownload);
  const buttonSize = compact ? "md" : "sm";

  const content = (
    <View
      style={styles.container(insets.bottom, insets.left, insets.right)}
      pointerEvents="box-none"
    >
      <View style={styles.toast} testID="download-toast">
        <View style={styles.summary}>
          <View style={styles.iconSlot}>
            <DownloadIcon status={activeDownload.status} />
          </View>
          <View style={styles.textContainer}>
            <Text
              style={styles.fileName}
              numberOfLines={activeDownload.status === "downloading" ? 1 : 2}
            >
              {activeDownload.fileName}
            </Text>
            <Text style={styles.status} accessibilityLiveRegion="polite">
              {getDownloadStatusText(activeDownload, t)}
            </Text>
            {activeDownload.status === "downloading" && activeDownload.progress && (
              <DownloadProgressBar
                percent={activeDownload.progress.percent}
                fileName={activeDownload.fileName}
              />
            )}
          </View>
          {activeDownload.status === "downloading" && activeDownload.cancellable && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.actions.cancel")}
              onPress={handleCancel}
              hitSlop={8}
              style={dismissStyle}
            >
              <ThemedClose uniProps={closeIcon} />
            </Pressable>
          )}
          {activeDownload.status !== "downloading" && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.actions.close")}
              onPress={handleDismiss}
              hitSlop={8}
              style={dismissStyle}
            >
              <ThemedClose uniProps={closeIcon} />
            </Pressable>
          )}
        </View>
        {canUseFileActions && (
          <FileActions
            download={activeDownload}
            size={buttonSize}
            onOpen={handleOpen}
            onReveal={handleReveal}
          />
        )}
        {canShare && (
          <View style={styles.actions}>
            <Button
              size={buttonSize}
              onPress={handleShare}
              disabled={activeDownload.fileAction?.status === "pending"}
              loading={activeDownload.fileAction?.status === "pending"}
            >
              {t("downloads.saveOrShare", { defaultValue: "Save or share" })}
            </Button>
          </View>
        )}
        {activeDownload.fileAction?.status === "error" && (
          <Text style={styles.error} accessibilityRole="alert">
            {activeDownload.fileAction.message}
          </Text>
        )}
      </View>
    </View>
  );

  return isWeb && typeof document !== "undefined"
    ? createPortal(content, getOverlayRoot())
    : content;
}

function dismissStyle({ hovered, pressed }: PressableStateCallbackType) {
  return [styles.dismiss, (hovered || pressed) && styles.dismissHighlighted];
}

function DownloadProgressBar({ percent, fileName }: { percent: number; fileName: string }) {
  const width: `${number}%` = `${Math.round(percent * 100)}%`;
  const fillStyle = useMemo(() => [styles.progressFill, { width }], [width]);
  return (
    <View
      style={styles.progressBar}
      accessibilityRole="progressbar"
      accessibilityLabel={fileName}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent * 100)}
    >
      <View style={fillStyle} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: (bottom: number, left: number, right: number) => ({
    position: "absolute",
    alignItems: "flex-end",
    zIndex: isWeb ? OVERLAY_Z.toast : 1000,
    bottom: theme.spacing[4] + bottom,
    left: theme.spacing[4] + left,
    right: theme.spacing[4] + right,
  }),
  toast: {
    width: "100%",
    maxWidth: 360,
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    padding: theme.spacing[3],
    ...theme.shadow.md,
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  iconSlot: {
    width: theme.iconSize.lg,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  textContainer: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  fileName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  status: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
  progressBar: {
    height: theme.spacing[0.5],
    backgroundColor: theme.colors.surface3,
    borderRadius: theme.borderRadius.full,
    marginTop: theme.spacing[1],
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.full,
  },
  dismiss: {
    width: theme.spacing[8],
    height: theme.spacing[8],
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    borderRadius: theme.borderRadius.md,
  },
  dismissHighlighted: {
    backgroundColor: theme.colors.interactionHighlight,
  },
}));
