// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { Component, useCallback, useState, type ErrorInfo, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import * as SplashScreen from "expo-splash-screen";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ScrollableCodeSurface } from "@/components/ui/scrollable-code-surface";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  buildClientErrorAgentPrompt,
  captureClientError,
  copyClientErrorText,
  getLatestClientErrorEntry,
  sendClientErrorReport,
  type ClientErrorEntry,
} from "@/features/diagnostics/client-errors/lazy";
import { formatCaughtValue } from "./root-error-details";

interface RootErrorBoundaryProps {
  children: ReactNode;
  onReload: () => void;
}

interface RootErrorBoundaryState {
  error: string | null;
}

export class RootErrorBoundary extends Component<RootErrorBoundaryProps, RootErrorBoundaryState> {
  state: RootErrorBoundaryState = {
    error: null,
  };

  static getDerivedStateFromError(error: unknown): Partial<RootErrorBoundaryState> {
    return { error: formatCaughtValue(error) };
  }

  componentDidCatch(error: unknown, errorInfo: ErrorInfo) {
    // A failure before Expo Router is ready leaves its native splash over this fallback.
    try {
      SplashScreen.hide();
    } catch {
      // Keep the recovery screen available if the splash module also failed.
    }
    console.error("[RootErrorBoundary] Unhandled render error", {
      error: formatCaughtValue(error),
      componentStack: errorInfo.componentStack,
    });
    captureClientError({
      source: "render",
      error,
      stack: typeof errorInfo.componentStack === "string" ? errorInfo.componentStack : null,
    });
  }

  render() {
    const { error } = this.state;
    if (error !== null) {
      return <RootErrorFallback error={error} onReload={this.props.onReload} />;
    }

    return this.props.children;
  }
}

// A stack trace is reference material, not the screen. Cap it so the message and
// the reload action stay the shape of the page; the rest scrolls.
const DETAILS_MAX_HEIGHT = 300;

interface RootErrorFallbackProps {
  error: string;
  onReload: () => void;
}

type FallbackStatus = "idle" | "sending" | "sent" | "draft" | "copied" | "fallbackCopied";

function buildFallbackErrorPrompt(error: string): string {
  const entry: ClientErrorEntry = getLatestClientErrorEntry() ?? {
    id: 0,
    at: new Date().toISOString(),
    source: "render",
    code: null,
    message: error,
    stack: null,
    hostServerId: null,
  };
  return buildClientErrorAgentPrompt({
    errors: [entry],
    context: { platform: Platform.OS },
  });
}

export function RootErrorFallback({ error, onReload }: RootErrorFallbackProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const isCompact = useIsCompactFormFactor();
  const [status, setStatus] = useState<FallbackStatus>("idle");

  const copyDetails = useCallback(() => {
    void (async () => {
      try {
        await copyClientErrorText(error);
        setStatus("copied");
      } catch {
        setStatus("idle");
      }
    })();
  }, [error]);

  const sendToAgent = useCallback(() => {
    if (status === "sending") return;
    setStatus("sending");
    void (async () => {
      const prompt = buildFallbackErrorPrompt(error);
      const result = await sendClientErrorReport(prompt).catch(() => null);
      if (result?.outcome === "sent") {
        setStatus("sent");
        return;
      }
      if (result?.outcome === "draft") {
        setStatus("draft");
        return;
      }
      await copyClientErrorText(error).catch(() => undefined);
      setStatus("fallbackCopied");
    })();
  }, [error, status]);

  let statusText: string | null = null;
  if (status === "sent") statusText = t("clientErrors.sent");
  else if (status === "draft") statusText = t("clientErrors.draftOpened");
  else if (status === "copied") statusText = t("clientErrors.copied");
  else if (status === "fallbackCopied") statusText = t("clientErrors.fallbackCopied");

  const actions = (
    <View style={styles.actions}>
      <Button variant="default" onPress={onReload} testID="root-error-boundary-reload">
        {t("common.actions.reload")}
      </Button>
      <Button
        variant="outline"
        onPress={sendToAgent}
        disabled={status === "sending"}
        testID="root-error-boundary-send"
      >
        {status === "sending" ? t("clientErrors.sending") : t("clientErrors.sendToAgent")}
      </Button>
      <Button variant="outline" onPress={copyDetails} testID="root-error-boundary-copy">
        {t("clientErrors.copyDetails")}
      </Button>
    </View>
  );

  // The fallback replaces the app tree, so it sits above the app's gesture root and needs its own:
  // the details scroll sideways under a gesture detector on native.
  return (
    <GestureHandlerRootView
      style={[
        styles.container,
        {
          paddingTop: insets.top,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
        },
      ]}
      testID="root-error-boundary"
    >
      <View style={styles.content}>
        <View style={styles.header} testID="root-error-boundary-header">
          <Text style={styles.title}>{t("rootError.title")}</Text>
          <Text style={styles.body}>{t("rootError.body")}</Text>
        </View>
        <View style={styles.details}>
          <Text style={styles.detailsLabel}>{t("rootError.details")}</Text>
          <ScrollableCodeSurface
            maxHeight={isCompact ? undefined : DETAILS_MAX_HEIGHT}
            style={styles.detailsSurface}
            scrollStyle={styles.detailsScroll}
            testID="root-error-boundary-details"
          >
            {error}
          </ScrollableCodeSurface>
        </View>
        {statusText ? (
          <Text style={styles.status} testID="root-error-boundary-status">
            {statusText}
          </Text>
        ) : null}
        {isCompact ? null : actions}
      </View>
      {isCompact ? <View style={styles.footer}>{actions}</View> : null}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  content: {
    flex: 1,
    alignSelf: "center",
    width: "100%",
    maxWidth: 420,
    justifyContent: "center",
    gap: theme.spacing[6],
    paddingHorizontal: theme.spacing[6],
    paddingVertical: theme.spacing[8],
  },
  header: {
    alignItems: "center",
    gap: theme.spacing[2],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
    textAlign: "center",
  },
  details: {
    flexShrink: 1,
    gap: theme.spacing[2],
  },
  detailsLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  detailsSurface: {
    flexShrink: 1,
  },
  detailsScroll: {
    flexShrink: 1,
  },
  footer: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 420,
    paddingHorizontal: theme.spacing[6],
    paddingBottom: theme.spacing[6],
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  status: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
