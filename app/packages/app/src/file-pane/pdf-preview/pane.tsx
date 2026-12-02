import { Text, View } from "react-native";
import { useState, useCallback } from "react";
import { useFileDownload } from "@/hooks/use-file-download";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import { useSessionStore } from "@/stores/session-store";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import type { WorkspaceFileLocation } from "@/workspace/file-open";
import { useLiveFile } from "../live-file/hook";
import { FilePanelBar } from "../bar";
import { FilePdfPreview, PdfLoading } from "./preview";
import { PDF_MAX_BYTES } from "./formats/index";
import { isWeb } from "@/constants/platform";
import type { FileReadResult } from "@getpaseo/client/internal/daemon-client";

function useRetainedPdfFile(file: FileReadResult | null, denied: boolean) {
  const [displayFile, setDisplayFile] = useState(file);
  if (denied) {
    if (displayFile) setDisplayFile(null);
  } else if (
    file &&
    file !== displayFile &&
    (!file.revision || file.revision !== displayFile?.revision)
  ) {
    setDisplayFile(file);
  }
  return displayFile;
}

// The caller keys this owner to host/root/path. Late reads cannot become the
// next document, and PDF bytes never enter the source editor or draft store.
export function PdfFilePane({
  serverId,
  workspaceRoot,
  location,
}: {
  serverId: string;
  workspaceRoot: string;
  location: WorkspaceFileLocation;
}) {
  const { t } = useTranslation();
  const download = useFileDownload({ serverId, workspaceRoot });
  const handleDownload = useCallback(
    () =>
      download({
        fileName: location.path.split(/[\\/]/).at(-1) || "document.pdf",
        path: location.path,
      }),
    [download, location.path],
  );
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const liveUpdates = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.workspaceFileEditing === true,
  );
  const target = resolveFilePreviewReadTarget({
    path: location.path.trim(),
    workspaceRoot: workspaceRoot.trim(),
  });
  const active = useRetainedPanelActive();
  const visible = useAppActivelyVisible();
  const enabled = Boolean(client && target && active && visible);
  const live = useLiveFile({
    client,
    cwd: target?.cwd ?? null,
    path: target?.path ?? null,
    enabled,
    liveUpdates,
    maxBytes: PDF_MAX_BYTES[isWeb ? "web" : "native"],
  });
  // Retain this document's page/zoom/password state across tab visibility reads.
  // A denied read removes it immediately. The keyed owner never crosses scopes.
  const displayFile = useRetainedPdfFile(live.file, !client || Boolean(live.error));
  let content;
  if (!client) {
    content = <Text style={styles.message}>{t("workspace.terminal.hostDisconnected")}</Text>;
  } else if (!enabled && !displayFile) {
    return null;
  } else if (live.error) {
    content = (
      <View style={styles.state}>
        <Text style={styles.message}>
          {live.error === "File is too large to display"
            ? t("panels.file.tooLargeToDisplay")
            : live.error}
        </Text>
        <Button variant="outline" size="sm" onPress={live.refresh} loading={live.isRetrying}>
          {t("common.actions.retry")}
        </Button>
      </View>
    );
  } else if (displayFile) {
    return (
      <View style={styles.container} testID="workspace-file-pane">
        <FilePanelBar size={displayFile.size} />
        <FilePdfPreview
          bytes={displayFile.bytes}
          size={displayFile.size}
          onDownload={handleDownload}
        />
      </View>
    );
  } else {
    content = <PdfLoading />;
  }
  return (
    <View style={styles.state} testID="workspace-file-pane">
      {content}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[4],
    gap: theme.spacing[2],
  },
  message: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
