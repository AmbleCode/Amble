import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Linking, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  cloudDesktopView,
  safeDesktopUrl,
  type BotCloudDesktopPort,
  type BotDesktopStatus,
} from "./cloud-desktop-model";
import { botsComputerDesktopKeys as D, botsComputerLiveKeys as L } from "./computer-pane-keys";
import { CLOUD_DESKTOP_UNAVAILABLE, startCloudDesktopCycle } from "./cloud-desktop-cycle";

const PREVIEW_INTERVAL_MS = 2000;
const previewStyle = { width: "100%", height: 220 } as const;

interface Props {
  /** `server_info.features.botCloudDesktop === true` for the Bot's computer. */
  supported: boolean;
  online: boolean;
  /** Retained panes pass false while hidden; requests and polling stop. */
  active: boolean;
  port: BotCloudDesktopPort | null;
}

/**
 * The Bot's cloud desktop, shown on the Computer pane's Screen tab: status line, the newest preview
 * frame and an Open desktop action. It is requested when the pane is shown and never assumed.
 * The request cycle (one start, then status reads) is `startCloudDesktopCycle`; this component
 * only presents it and restarts it when the Bot, computer, visibility or connection changes.
 */
export function BotCloudDesktop({ supported, online, active, port }: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<BotDesktopStatus | null>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopped, setStopped] = useState(false);
  const usable = supported && online && active && port !== null;

  useEffect(() => {
    // A new Bot, computer or visibility starts from nothing: no earlier answer is carried over.
    setStatus(null);
    setFrame(null);
    setError(null);
    setStopped(false);
    if (!usable || !port) return undefined;
    return startCloudDesktopCycle(
      port,
      { onStatus: setStatus, onFrame: setFrame, onError: setError },
      { intervalMs: PREVIEW_INTERVAL_MS },
    );
  }, [usable, port]);

  const open = useCallback(async () => {
    if (!port || opening) return;
    setOpening(true);
    setError(null);
    try {
      const result = await port.open();
      const url = result.ok ? safeDesktopUrl(result.url) : null;
      if (result.ok && url) await Linking.openURL(url);
      else if (!result.ok)
        setError(result.reason === "NOT_RUNNING" ? D.notRunning : D.reason[result.reason]);
      else setError("SONG_COMPUTER_DESKTOP_URL_REFUSED");
    } catch {
      setError(CLOUD_DESKTOP_UNAVAILABLE);
    } finally {
      setOpening(false);
    }
  }, [port, opening]);

  const stop = useCallback(async () => {
    if (!port || stopping) return;
    setStopping(true);
    setError(null);
    try {
      const next = await port.stop();
      setStatus(next);
      setFrame(null);
      setStopped(true);
    } catch {
      setError(L.desktop.failed);
    } finally {
      setStopping(false);
    }
  }, [port, stopping]);

  const previewSource = useMemo(() => ({ uri: `data:image/png;base64,${frame ?? ""}` }), [frame]);
  const view = cloudDesktopView({
    supported,
    online,
    status: usable ? status : null,
    error: usable ? error : null,
  });
  let body: string;
  switch (view.kind) {
    case "unsupported":
      body = D.unsupported;
      break;
    case "offline":
      body = D.offline;
      break;
    case "starting":
      body = D.starting;
      break;
    case "unreachable":
      body = D.unreachable;
      break;
    case "running":
      body = D.running;
      break;
    default:
      body = D.reason[view.reason];
  }
  // A person's Stop is not the same state as "this computer has no runtime yet".
  if (stopped && view.kind === "unavailable" && view.reason === "NO_RUNTIME") body = L.desktop.stopped;
  return (
    <View style={styles.card} testID="song-cloud-desktop">
      <Text style={styles.label} accessibilityRole="header">
        {t(D.title)}
      </Text>
      {view.kind === "running" && frame && (
        <Image
          accessibilityLabel={t(D.preview)}
          source={previewSource}
          style={previewStyle}
          resizeMode="contain"
        />
      )}
      <View style={styles.footer}>
        <Text
          style={styles.status}
          accessibilityLiveRegion="polite"
          testID="song-cloud-desktop-state"
        >
          {t(body)}
        </Text>
        {view.kind === "running" && (
          <>
            <Button size="sm" disabled={opening || stopping} onPress={open}>
              {t(D.open)}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={opening || stopping}
              onPress={stop}
            >
              {stopping ? t(L.desktop.stopping) : t(L.desktop.stop)}
            </Button>
          </>
        )}
      </View>
      {error && view.kind !== "unreachable" && (
        <Text accessibilityRole="alert" style={styles.error}>
          {t(error)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    paddingHorizontal: theme.spacing[3],
    paddingTop: theme.spacing[2],
  },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  status: {
    flex: 1,
    flexBasis: 160,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[2],
  },
}));
