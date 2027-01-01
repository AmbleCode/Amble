import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { DaemonClient, FileReadResult } from "@getpaseo/client/internal/daemon-client";
import type { FilePreviewReadTarget } from "@/file-explorer/preview-target";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import { useSessionStore } from "@/stores/session-store";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import { useLiveFile } from "@/file-pane/live-file/hook";
import { describeFileReadError } from "@/file-pane/read-error";
import { ReaderChromeProvider, formatReaderSize } from "@/features/file-previews/reader-chrome";
import type { WorkspaceFileLocation } from "@/workspace/file-open";
import { SpreadsheetPreview } from "./preview";
import { SPREADSHEET_MAX_BYTES } from "./formats";
const EditableSpreadsheetPreview = lazy(() =>
  import("./editable-preview").then((module) => ({ default: module.EditableSpreadsheetPreview })),
);

function useDisplayFile(file: FileReadResult | null, denied: boolean) {
  const [displayFile, setDisplayFile] = useState<FileReadResult | null>(null);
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

// FilePane keys this owner to the host, root and path; refreshes retain the selected
// worksheet when bytes are unchanged, and any denied read removes the document.
export function SpreadsheetFilePane({
  serverId,
  workspaceRoot,
  location,
  actions,
}: {
  serverId: string;
  workspaceRoot: string;
  location: WorkspaceFileLocation;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const connected = useHostRuntimeIsConnected(serverId);
  const needsLiveConnection = /\.(numbers|xlsb)$/i.test(location.path);
  const available = Boolean(client && (!needsLiveConnection || connected));
  const liveUpdates = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.workspaceFileEditing === true,
  );
  const editable = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.workspaceSpreadsheetEditing === true,
  );
  const target = resolveFilePreviewReadTarget({ path: location.path, workspaceRoot });
  const active = useRetainedPanelActive();
  const visible = useAppActivelyVisible();
  const live = useLiveFile({
    client,
    cwd: target?.cwd ?? null,
    path: target?.path ?? null,
    enabled: Boolean(available && target && active && visible),
    liveUpdates,
    maxBytes: SPREADSHEET_MAX_BYTES,
  });
  const displayFile = useDisplayFile(live.file, !available || Boolean(live.error));
  if (available && client && !live.error && displayFile) {
    return (
      <View style={styles.container} testID="workspace-file-pane">
        <ReaderChromeProvider sizeLabel={formatReaderSize(displayFile.size)}>
          <SpreadsheetFileContent
            file={displayFile}
            filename={location.path}
            client={client}
            target={target}
            editable={editable}
            enabled={active && visible}
            onReload={live.refresh}
          />
        </ReaderChromeProvider>
        {actions}
      </View>
    );
  }
  return (
    <View style={styles.state} testID="workspace-file-pane">
      <Text style={styles.message}>
        {!available
          ? t("workspace.terminal.hostDisconnected")
          : live.error
              ? describeFileReadError(live.error, t)
              : t("panels.file.loading")}
      </Text>
      {available && live.error ? (
        <Button variant="outline" size="sm" onPress={live.refresh} loading={live.isRetrying}>
          {t("common.actions.retry")}
        </Button>
      ) : null}
    </View>
  );
}

function SpreadsheetFileContent({
  file,
  filename,
  client,
  target,
  editable,
  enabled,
  onReload,
}: {
  file: FileReadResult;
  filename: string;
  client: DaemonClient;
  target: FilePreviewReadTarget | null;
  editable: boolean;
  enabled: boolean;
  onReload(): void;
}) {
  const { t } = useTranslation();
  const loading = useMemo(
    () => <Text style={styles.message}>{t("panels.file.loading")}</Text>,
    [t],
  );
  if (file.bytes.byteLength !== file.size)
    return <Text style={styles.message}>{t("spreadsheet.unavailable")}</Text>;
  if (editable && target && /\.xlsx$/i.test(filename) && file.revision)
    return (
      <Suspense fallback={loading}>
        <EditableSpreadsheetPreview
          file={file}
          filename={filename}
          client={client}
          cwd={target.cwd}
          path={target.path}
          enabled={enabled}
          onReload={onReload}
        />
      </Suspense>
    );
  return <SpreadsheetPreview bytes={file.bytes} filename={filename} />;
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
