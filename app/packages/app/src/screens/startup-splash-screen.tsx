// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AmbleStartupMark, AmbleLogo } from "@/features/navigation/branding";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { openBugReport } from "@/utils/bug-report";
import { openExternalUrl } from "@/utils/open-external-url";
import BookOpen from "lucide-react-native/icons/book-open";
import Copy from "lucide-react-native/icons/copy";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import Wrench from "lucide-react-native/icons/wrench";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getDesktopDaemonLogs, type DesktopDaemonLogs } from "@/desktop/daemon/desktop-daemon";
import type { DaemonStartResult } from "@/runtime/daemon-start-service";
import type { StartupBlocker } from "@/navigation/host-runtime-bootstrap";
import {
  getStartupRepairPresentation,
  runStartupRepair,
  type StartupRepairReport,
} from "@/features/diagnostics/startup-repair";
import { TitlebarDragSurface } from "@/components/desktop/titlebar-drag-surface";
import { getIsElectron, isWeb } from "@/constants/platform";
import { useNativeSplashHold } from "@/native-splash";
import { CODE_SURFACE_DATASET } from "@/styles/code-surface";

interface StartupSplashScreenProps {
  bootstrapState?: {
    splashError: string | null;
    retry: () => void | Promise<DaemonStartResult | null>;
    startupBlocker?: StartupBlocker;
  };
}

// A normal launch shows only the logo; a slow one says what it is waiting for.
const STARTING_TEXT_AFTER_MS = 8_000;
const STILL_STARTING_TEXT_AFTER_MS = 30_000;

function useStartupProgressKey(active: boolean): "starting" | "stillStarting" | null {
  const [key, setKey] = useState<"starting" | "stillStarting" | null>(null);
  useEffect(() => {
    if (!active) {
      setKey(null);
      return;
    }
    const first = setTimeout(() => setKey("starting"), STARTING_TEXT_AFTER_MS);
    const second = setTimeout(() => setKey("stillStarting"), STILL_STARTING_TEXT_AFTER_MS);
    return () => {
      clearTimeout(first);
      clearTimeout(second);
    };
  }, [active]);
  return key;
}

type StartupRepairState =
  | { status: "idle" }
  | { status: "running" }
  | { status: "done"; report: StartupRepairReport };

function openHelp(): void {
  void openExternalUrl("https://www.amblecode.com/docs/troubleshooting.html#startup");
}

const styles = StyleSheet.create((theme) => ({
  container: {
    position: "relative",
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface0,
    paddingHorizontal: theme.spacing[8],
    paddingVertical: theme.spacing[8],
  },
  progressText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing[6],
    textAlign: "center",
  },
  errorScreen: {
    position: "relative",
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  errorScrollView: {
    flex: 1,
    ...(isWeb
      ? {
          overflowX: "auto",
          overflowY: "auto",
          WebkitAppRegion: "no-drag",
        }
      : null),
  },
  errorScrollContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingHorizontal: theme.spacing[8],
    paddingVertical: theme.spacing[8],
    paddingTop: theme.spacing[16],
  },
  errorContent: {
    alignItems: "stretch",
    maxWidth: 720,
    width: "100%",
    gap: theme.spacing[6],
  },
  errorHeader: {
    alignItems: "flex-start",
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    textAlign: "left",
  },
  errorDescription: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 22,
  },
  errorMessage: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.code,
    lineHeight: 20,
    fontFamily: theme.fontFamily.mono,
  },
  logsMeta: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  logsContainer: {
    height: 200,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  logsScroll: {
    flexGrow: 0,
  },
  logsContent: {
    padding: theme.spacing[4],
  },
  logsText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
    color: theme.colors.foreground,
    lineHeight: 18,
    ...(isWeb
      ? {
          whiteSpace: "pre",
          overflowWrap: "normal",
        }
      : null),
  },
  actionRow: {
    flexDirection: "row",
    gap: theme.spacing[3],
    flexWrap: "wrap",
  },
  repairNotice: {
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    padding: theme.spacing[4],
    gap: theme.spacing[2],
  },
  repairNoticeSuccess: {
    backgroundColor: theme.colors.statusSuccessTint,
    borderColor: theme.colors.statusSuccess,
  },
  repairNoticeWarning: {
    backgroundColor: theme.colors.statusWarningTint,
    borderColor: theme.colors.statusWarning,
  },
  repairNoticeError: {
    backgroundColor: theme.colors.statusDangerTint,
    borderColor: theme.colors.statusDanger,
  },
  repairTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    textAlign: "left",
  },
  repairTitleSuccess: { color: theme.colors.statusSuccess },
  repairTitleWarning: { color: theme.colors.statusWarning },
  repairTitleError: { color: theme.colors.statusDanger },
  repairText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
  repairDetail: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
  repairTechnical: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
    color: theme.colors.foregroundMuted,
    lineHeight: 18,
    // Paths are long. Unlike the log pane, this block wraps rather than clipping.
    ...(isWeb
      ? {
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
        }
      : null),
  },
}));

/** One notice and one title style per result tone, so the render has no nesting. */
function repairToneStyles(tone: "success" | "warning" | "error") {
  switch (tone) {
    case "success":
      return { notice: styles.repairNoticeSuccess, title: styles.repairTitleSuccess };
    case "warning":
      return { notice: styles.repairNoticeWarning, title: styles.repairTitleWarning };
    case "error":
      return { notice: styles.repairNoticeError, title: styles.repairTitleError };
  }
}

export function StartupSplashScreen({ bootstrapState }: StartupSplashScreenProps) {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const [daemonLogs, setDaemonLogs] = useState<DesktopDaemonLogs | null>(null);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [repair, setRepair] = useState<StartupRepairState>({ status: "idle" });
  const repairInFlight = useRef(false);

  const isError = bootstrapState !== undefined && bootstrapState.splashError !== null;
  useNativeSplashHold(!isError);
  const progressKey = useStartupProgressKey(
    !isError && bootstrapState?.startupBlocker?.kind === "managed-daemon-starting",
  );

  useEffect(() => {
    if (!isError) {
      setDaemonLogs(null);
      setLogsError(null);
      setIsLoadingLogs(false);
      setRepair({ status: "idle" });
      repairInFlight.current = false;
      return;
    }

    let isCancelled = false;
    setIsLoadingLogs(true);
    setLogsError(null);

    void getDesktopDaemonLogs()
      .then((logs) => {
        if (isCancelled) {
          return;
        }
        setDaemonLogs(logs);
        return;
      })
      .catch((error) => {
        if (isCancelled) {
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        setDaemonLogs(null);
        setLogsError(t("startup.logs.loadFailed", { message }));
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoadingLogs(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [isError, t]);

  const logsText = useMemo(() => {
    if (isLoadingLogs) {
      return t("startup.logs.loading");
    }
    if (daemonLogs?.contents) {
      return daemonLogs.contents;
    }
    if (logsError) {
      return logsError;
    }
    return t("startup.logs.unavailable");
  }, [daemonLogs?.contents, isLoadingLogs, logsError, t]);

  const repairPresentation = useMemo(
    () => (repair.status === "done" ? getStartupRepairPresentation(repair.report) : null),
    [repair],
  );

  const handleCopyLogs = useCallback(() => {
    const logPayload = daemonLogs?.logPath
      ? `${daemonLogs.logPath}\n\n${daemonLogs.contents}`
      : logsText;
    // The repair diagnosis belongs with the logs: it is what a report needs.
    const payload = repairPresentation?.technical
      ? `${logPayload}\n\n${repairPresentation.technical}`
      : logPayload;
    void Clipboard.setStringAsync(payload);
  }, [daemonLogs?.logPath, daemonLogs?.contents, logsText, repairPresentation?.technical]);

  const handleRepairStartupFiles = useCallback(() => {
    if (!bootstrapState || repairInFlight.current) return;
    repairInFlight.current = true;
    setRepair({ status: "running" });
    void (async () => {
      try {
        const report = await runStartupRepair({
          retry: async () => (await bootstrapState.retry()) ?? null,
        });
        repairInFlight.current = false;
        setRepair({ status: "done", report });
      } catch (error: unknown) {
        repairInFlight.current = false;
        setRepair({
          status: "done",
          report: {
            status: "unavailable",
            reason: "command-rejected",
            error: error instanceof Error ? error.message : String(error),
          },
        });
      }
    })();
  }, [bootstrapState]);

  const copyIcon = useMemo(
    () => <Copy size={16} color={theme.colors.foreground} />,
    [theme.colors.foreground],
  );
  const warningIcon = useMemo(
    () => <TriangleAlert size={16} color={theme.colors.foreground} />,
    [theme.colors.foreground],
  );
  const bookIcon = useMemo(
    () => <BookOpen size={16} color={theme.colors.foreground} />,
    [theme.colors.foreground],
  );
  const repairIcon = useMemo(
    () => <Wrench size={16} color={theme.colors.foreground} />,
    [theme.colors.foreground],
  );
  const retryIcon = useMemo(
    () => <RotateCw size={16} color={theme.colors.palette.white} />,
    [theme.colors.palette.white],
  );
  const isRepairing = repair.status === "running";

  if (!isError) {
    return (
      <TitlebarDragSurface testID="startup-splash" style={styles.container}>
        <AmbleStartupMark size={getIsElectron() ? 192 : 144} />
        {progressKey ? (
          <Text accessibilityLiveRegion="polite" style={styles.progressText}>
            {t(`startup.${progressKey}`)}
          </Text>
        ) : null}
      </TitlebarDragSurface>
    );
  }

  return (
    <TitlebarDragSurface style={styles.errorScreen}>
      <ScrollView
        style={styles.errorScrollView}
        contentContainerStyle={styles.errorScrollContent}
        showsVerticalScrollIndicator
      >
        <View style={styles.errorContent}>
          <View style={styles.errorHeader}>
            <AmbleLogo size={64} />
            <Text style={styles.title}>{t("startup.errorTitle")}</Text>
          </View>

          <Text style={styles.errorDescription}>{t("startup.errorDescription")}</Text>

          <Text dataSet={CODE_SURFACE_DATASET} style={styles.errorMessage}>
            {bootstrapState.splashError}
          </Text>

          <Text style={styles.logsMeta}>{t("startup.autoContinue")}</Text>

          {isRepairing ? (
            <View
              testID="startup-repair-progress"
              accessibilityLiveRegion="polite"
              style={[styles.repairNotice, styles.repairNoticeWarning]}
            >
              <Text style={[styles.repairTitle, styles.repairTitleWarning]}>
                {t("startup.repair.actionBusy")}
              </Text>
              <Text style={styles.repairDetail}>{t("startup.repair.busyDetail")}</Text>
            </View>
          ) : null}

          {repairPresentation ? (
            <View
              testID="startup-repair-result"
              accessibilityRole="alert"
              style={[styles.repairNotice, repairToneStyles(repairPresentation.tone).notice]}
            >
              <Text style={[styles.repairTitle, repairToneStyles(repairPresentation.tone).title]}>
                {repairPresentation.title}
              </Text>
              {repairPresentation.detail ? (
                <Text style={styles.repairDetail}>{repairPresentation.detail}</Text>
              ) : null}
              {repairPresentation.prerequisite ? (
                <Text style={styles.repairText}>{repairPresentation.prerequisite}</Text>
              ) : null}
              {repairPresentation.technical ? (
                <Text dataSet={CODE_SURFACE_DATASET} selectable style={styles.repairTechnical}>
                  {repairPresentation.technical}
                </Text>
              ) : null}
            </View>
          ) : null}

          {daemonLogs?.logPath ? <Text style={styles.logsMeta}>{daemonLogs.logPath}</Text> : null}

          <View style={styles.logsContainer}>
            <ScrollView
              style={styles.logsScroll}
              contentContainerStyle={styles.logsContent}
              showsVerticalScrollIndicator
            >
              <Text dataSet={CODE_SURFACE_DATASET} selectable style={styles.logsText}>
                {logsText}
              </Text>
            </ScrollView>
          </View>

          <View style={styles.actionRow}>
            <Button variant="secondary" leftIcon={copyIcon} onPress={handleCopyLogs}>
              Copy logs
            </Button>
            <Button variant="outline" leftIcon={warningIcon} onPress={openBugReport}>
              Open GitHub issue
            </Button>
            <Button variant="outline" leftIcon={bookIcon} onPress={openHelp}>
              Help
            </Button>
            <Button
              variant="secondary"
              testID="startup-repair-button"
              leftIcon={repairIcon}
              loading={isRepairing}
              onPress={handleRepairStartupFiles}
            >
              {isRepairing ? t("startup.repair.actionBusy") : t("startup.repair.action")}
            </Button>
            <Button variant="default" leftIcon={retryIcon} onPress={bootstrapState.retry}>
              Retry
            </Button>
          </View>
        </View>
      </ScrollView>
    </TitlebarDragSurface>
  );
}
