import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Download from "lucide-react-native/icons/download";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import { useAppVisible } from "@/hooks/use-app-visible";
import { useFileDownload } from "@/hooks/use-file-download";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useLocalVideoSource } from "./use-local-video-source";
import { LocalVideoViewer } from "./viewer";

/** The file tab's video player. It plays through the same source and viewer as chat video links. */
export function VideoFilePane({
  serverId,
  workspaceRoot,
  path,
}: {
  serverId: string;
  workspaceRoot: string;
  path: string;
}) {
  const { t } = useTranslation();
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const hosts = useHosts();
  const daemonProfile = useMemo(
    () => hosts.find((host) => host.serverId === serverId),
    [hosts, serverId],
  );
  const target = useMemo(
    () => resolveFilePreviewReadTarget({ path: path.trim(), workspaceRoot: workspaceRoot.trim() }),
    [path, workspaceRoot],
  );
  // A hidden tab or app stops playback and releases the video. Losing window focus does not.
  const isActive = useRetainedPanelActive();
  const isVisible = useAppVisible();
  const enabled = isActive && isVisible;
  const source = useLocalVideoSource({
    client,
    daemonProfile,
    cwd: target?.cwd ?? null,
    path: target?.path ?? null,
    enabled,
  });
  const fileName = path.split(/[\\/]/).pop() ?? path;
  const download = useFileDownload({ serverId, workspaceRoot: target?.cwd ?? workspaceRoot });
  const handleDownload = useCallback(() => {
    if (target) download({ fileName, path: target.path });
  }, [download, fileName, target]);

  if (!enabled) return null;
  if (source.status === "ready") {
    return (
      <View style={styles.container} testID="video-file-preview">
        <LocalVideoViewer
          uri={source.uri}
          label={t("panels.file.videoPlayerLabel", { filename: fileName })}
        />
      </View>
    );
  }
  if (source.status === "loading") {
    return (
      <View style={styles.state}>
        <LoadingSpinner color={styles.message.color} />
      </View>
    );
  }
  return (
    <View style={styles.state}>
      <Text style={styles.message}>
        {source.status === "error" ? source.message : t("panels.file.videoLocalOnly")}
      </Text>
      <Button variant="outline" leftIcon={Download} onPress={handleDownload}>
        {t("workspace.fileActions.download")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0 },
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
}));
