import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { getDesktopHost } from "@/desktop/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import {
  useVscodiumIdeInstalled,
  VscodiumRemoteView,
} from "@/features/plugin-inventory/extensions";
import { usePaneContext } from "@/panels/pane-context";
import { definePanel } from "@/panels/panel-registry";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import { router } from "expo-router";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { resolveWorkspaceFilePaths } from "@/workspace/file-open";
import { vscodiumPanelPresentation } from "./vscodium-panel-shared";
import {
  ensureVscodiumWebview,
  parkVscodiumWebview,
  presentVscodiumWebview,
} from "./vscodium-webview-host";

interface IdeViewSnapshot {
  installed: boolean;
  running: boolean;
  origin?: string;
  partition?: string;
  url?: string;
  code?: string;
}

function VscodiumPanel() {
  const { t } = useTranslation();
  const { serverId, workspaceId, target } = usePaneContext();
  const workspaceDirectory = useWorkspaceDirectory(serverId, workspaceId);
  const isLocalWorkspace = useIsLocalDaemon(serverId);
  const installed = useVscodiumIdeInstalled();
  const active = useRetainedPanelActive();
  const bridge = getDesktopHost()?.extensions?.vscodiumView;
  const [snapshot, setSnapshot] = useState<IdeViewSnapshot | null>(null);
  const [attempt, setAttempt] = useState(0);
  const bumpAttempt = useCallback(() => setAttempt((value) => value + 1), []);
  const [anchor, setAnchorElement] = useState<HTMLElement | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const key = `${serverId}:${workspaceId}`;
  const openAddons = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "addons")),
    [serverId],
  );
  const initialFile = target.kind === "vscodium" ? target.initialFile : undefined;

  useEffect(() => {
    if (!bridge || !workspaceDirectory || !isLocalWorkspace) return;
    let cancelled = false;
    setSnapshot(null);
    const resolved = initialFile
      ? resolveWorkspaceFilePaths({ path: initialFile.path, workspaceRoot: workspaceDirectory })
      : null;
    const lineStart = resolved ? initialFile?.lineStart : undefined;
    const columnStart = lineStart ? initialFile?.columnStart : undefined;
    void (async () => {
      try {
        const next = await bridge({
          action: "open",
          folder: workspaceDirectory,
          ...(resolved ? { filePath: resolved.absolutePath } : {}),
          ...(lineStart ? { lineStart } : {}),
          ...(columnStart ? { columnStart } : {}),
        });
        if (!cancelled) setSnapshot(next);
      } catch {
        if (!cancelled)
          setSnapshot({ installed: true, running: false, code: "TOOL_RUNTIME_SETUP" });
      }
    })();
    return () => {
      cancelled = true;
    };
    // A folder change or an explicit retry may (re)start the editor. Revealing the
    // same tab with another file must not reload its unsaved work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, bridge, isLocalWorkspace, workspaceDirectory]);

  useEffect(() => {
    if (!snapshot?.running || !snapshot.url || !snapshot.partition) return;
    ensureVscodiumWebview(key, { url: snapshot.url, partition: snapshot.partition });
  }, [key, snapshot?.partition, snapshot?.running, snapshot?.url]);

  // A crash, a shared-engine restart or the standalone window's release can end
  // the session while this page is parked. Reopen it when the page is active again.
  useEffect(() => {
    if (!bridge || !active || !snapshot?.running) return;
    const timer = setInterval(() => {
      void (async () => {
        try {
          const next = await bridge({ action: "get" });
          if (!next.running) bumpAttempt();
        } catch {
          bumpAttempt();
        }
      })();
    }, 5000);
    return () => clearInterval(timer);
  }, [active, bridge, bumpAttempt, snapshot?.running]);

  useEffect(
    () => () => {
      parkVscodiumWebview(key);
    },
    [key],
  );

  const updateBounds = useCallback(() => {
    const node = anchorRef.current;
    if (!node || !active) {
      parkVscodiumWebview(key);
      return;
    }
    presentVscodiumWebview(key, node, node.parentElement);
  }, [active, key]);

  const setAnchor = useCallback((node: unknown) => {
    const element = node instanceof HTMLElement ? node : null;
    anchorRef.current = element;
    setAnchorElement(element);
  }, []);

  useEffect(() => {
    if (!anchor) return;
    updateBounds();
    const frame = requestAnimationFrame(updateBounds);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateBounds);
    observer?.observe(anchor);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [anchor, updateBounds]);

  useEffect(() => {
    if (!active) {
      parkVscodiumWebview(key);
      return;
    }
    updateBounds();
  }, [active, key, updateBounds]);

  useEffect(() => {
    window.addEventListener("resize", updateBounds);
    document.addEventListener("scroll", updateBounds, true);
    return () => {
      window.removeEventListener("resize", updateBounds);
      document.removeEventListener("scroll", updateBounds, true);
    };
  }, [updateBounds]);

  // The IDE for a project on another computer runs there and is streamed here, so
  // this computer's desktop bridge and install state do not apply.
  if (!isLocalWorkspace)
    return <VscodiumRemoteView serverId={serverId} workspaceId={workspaceId} />;
  if (!bridge) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{t("VSCodium IDE")}</Text>
        <Text style={styles.hint}>
          {t("The embedded IDE is available in the Amble desktop app.")}
        </Text>
      </View>
    );
  }
  if (!installed) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{t("VSCodium IDE is not installed")}</Text>
        <Text style={styles.hint}>
          {t("Install it from Settings > Add-ons, then open a file again.")}
        </Text>
        <Button variant="outline" onPress={openAddons}>
          {t("Open Add-ons")}
        </Button>
      </View>
    );
  }
  if (!workspaceDirectory) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>{t("panels.file.directoryMissing")}</Text>
      </View>
    );
  }
  if (snapshot?.running) {
    return <View ref={setAnchor} style={styles.host} testID="vscodium-ide-page" />;
  }
  if (snapshot === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>{t("Opening VSCodium IDE…")}</Text>
      </View>
    );
  }
  let failure = t("The IDE could not start. Retry, or reinstall it from Settings > Add-ons.");
  if (snapshot.code === "IDE_WINDOW_OPEN") {
    failure = t("Close the VSCodium IDE window, then open the file again.");
  } else if (snapshot.code === "TOOL_RUNTIME_CORRUPT") {
    failure = t("The downloaded IDE is damaged. Install it again from Settings > Add-ons.");
  }
  return (
    <View style={styles.center}>
      <Text style={styles.title}>{t("Could not open VSCodium IDE")}</Text>
      <Text style={styles.hint}>{failure}</Text>
      <Button variant="outline" onPress={bumpAttempt}>
        {t("Retry")}
      </Button>
      <Button variant="ghost" onPress={openAddons}>
        {t("Open Add-ons")}
      </Button>
    </View>
  );
}

export const vscodiumPanelRegistration = definePanel("vscodium", {
  component: VscodiumPanel,
  presentation: vscodiumPanelPresentation,
});

const styles = StyleSheet.create((theme) => ({
  host: {
    flex: 1,
  },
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
