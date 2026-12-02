import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import {
  getIdeStreamBridge,
  HostedRenderedViewer,
  IDE_STREAM_SCRIPT,
  IDE_STREAM_VIEWPORT,
  mayStreamIde,
  type RenderedPreviewInput,
} from "@/features/app-development/app-preview";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { ideStreamFailure } from "./vscodium-remote-failure";

const STATE_POLL_MS = 3000;

type ViewState =
  | { phase: "opening" }
  | { phase: "ready"; viewerId: string }
  | { phase: "error"; code: string };

/**
 * The project's IDE running on the computer that hosts it, streamed through the
 * host's rendered-browser lease. Pixels and input only: the editor, its
 * extensions and the connection token stay on the host.
 */
export function VscodiumRemoteView({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const connected = useHostRuntimeIsConnected(serverId);
  const client = useHostRuntimeClient(serverId);
  const supported = connected && mayStreamIde(client);
  const [state, setState] = useState<ViewState>({ phase: "opening" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (!supported) return;
    const bridge = getIdeStreamBridge();
    let disposed = false;
    let viewerId: string | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState({ phase: "opening" });
    const poll = async () => {
      if (disposed || !viewerId) return;
      try {
        const value = await bridge.state({ viewerId });
        if (disposed) return;
        if (!["loading", "ready"].includes(value.state)) {
          setState({ phase: "error", code: value.code ?? "PREVIEW_APP_STOPPED" });
          return;
        }
        timer = setTimeout(() => void poll(), STATE_POLL_MS);
      } catch (error) {
        if (!disposed) setState({ phase: "error", code: ideStreamFailure(error) });
      }
    };
    void (async () => {
      try {
        const viewer = await bridge.open({
          serverId,
          target: { workspaceId, scriptName: IDE_STREAM_SCRIPT },
          browserId: `ide-${workspaceId}`,
          viewport: IDE_STREAM_VIEWPORT,
        });
        if (disposed) {
          void bridge.close({ viewerId: viewer.viewerId }).catch(() => undefined);
          return;
        }
        viewerId = viewer.viewerId;
        setState({ phase: "ready", viewerId: viewer.viewerId });
        timer = setTimeout(() => void poll(), STATE_POLL_MS);
      } catch (error) {
        if (!disposed) setState({ phase: "error", code: ideStreamFailure(error) });
      }
    })();
    return () => {
      disposed = true;
      clearTimeout(timer);
      if (viewerId) void bridge.close({ viewerId }).catch(() => undefined);
    };
  }, [attempt, serverId, supported, workspaceId]);

  const viewerId = state.phase === "ready" ? state.viewerId : null;
  const frame = useCallback(() => {
    const bridge = getIdeStreamBridge();
    if (!viewerId || !bridge.renderedFrame)
      return Promise.reject(new Error("PREVIEW_CLIENT_UNAVAILABLE"));
    return bridge.renderedFrame({ viewerId });
  }, [viewerId]);
  const input = useCallback(
    (event: RenderedPreviewInput) => {
      const bridge = getIdeStreamBridge();
      if (!viewerId || !bridge.renderedInput)
        return Promise.reject(new Error("PREVIEW_CLIENT_UNAVAILABLE"));
      return bridge.renderedInput({ viewerId, event });
    },
    [viewerId],
  );
  const onFailure = useCallback(
    (reason?: unknown) => setState({ phase: "error", code: ideStreamFailure(reason) }),
    [],
  );

  if (!supported) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{t("This project is on another computer")}</Text>
        <Text style={styles.hint}>
          {connected
            ? t(
                "Update Amble on that computer to open its IDE here. Meanwhile, files open in Amble's editor.",
              )
            : t("Reconnect to that computer to open its IDE here.")}
        </Text>
      </View>
    );
  }
  if (state.phase === "error") {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{t("Could not open the IDE on that computer")}</Text>
        <Text style={styles.hint}>{failureMessage(state.code, t)}</Text>
        <Button variant="outline" onPress={retry}>
          {t("Retry")}
        </Button>
      </View>
    );
  }
  if (state.phase === "opening" || !active) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>{t("Opening the IDE on that computer…")}</Text>
      </View>
    );
  }
  return (
    <View style={styles.host} testID="vscodium-ide-remote">
      <HostedRenderedViewer
        width={IDE_STREAM_VIEWPORT.width}
        height={IDE_STREAM_VIEWPORT.height}
        frame={frame}
        frameDelayMs={getIdeStreamBridge().renderedFrameDelayMs?.(state.viewerId)}
        videoStream={getIdeStreamBridge().renderedVideoStream?.(state.viewerId)}
        input={input}
        onFailure={onFailure}
      />
    </View>
  );
}

function failureMessage(code: string, t: (key: string) => string): string {
  switch (code) {
    case "PREVIEW_ACCESS_UNAVAILABLE":
      return t(
        "The VSCodium IDE isn't ready on that computer. Install it from Settings > Add-ons there and close any IDE window it has open, then retry.",
      );
    case "PREVIEW_ACCESS_DENIED":
      return t("Your access doesn't include this project's IDE.");
    case "PREVIEW_DISCONNECTED":
      return t("Lost the connection to that computer. Retry once it is back.");
    default:
      return `${t("The IDE stopped or could not start.")} (${code})`;
  }
}

const styles = StyleSheet.create((theme) => ({
  host: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
