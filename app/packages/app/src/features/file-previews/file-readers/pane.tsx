import { useCallback, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { FileReadResult } from "@getpaseo/client/internal/daemon-client";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import { useFileDownload } from "@/hooks/use-file-download";
import { useSessionStore } from "@/stores/session-store";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import { useLiveFile } from "@/file-pane/live-file/hook";
import { describeFileReadError } from "@/file-pane/read-error";
import {
  formatReaderSize,
  ReaderChromeProvider,
  ReaderPreferencesProvider,
  ReaderStatusView,
  ReaderToolbar,
} from "@/features/file-previews/reader-chrome";
import type { WorkspaceFileLocation } from "@/workspace/file-open";
import { FILE_READER_MAX_BYTES } from "./formats";
import { FileReaderPreview } from "./preview";

function useRetainedFile(file: FileReadResult | null, denied: boolean) {
  const [retained, setRetained] = useState<FileReadResult | null>(null);
  if (denied) {
    if (retained) setRetained(null);
  } else if (
    file &&
    file !== retained &&
    (!file.revision || file.revision !== retained?.revision)
  ) {
    setRetained(file);
  }
  return retained;
}

function completeFile(file: FileReadResult | null): file is FileReadResult {
  return Boolean(file && file.size <= FILE_READER_MAX_BYTES && file.bytes.byteLength === file.size);
}

function FileReaderState({
  connected,
  error,
  hasFile,
  retry,
  retrying,
}: {
  connected: boolean;
  error: string | null;
  hasFile: boolean;
  retry: () => void;
  retrying: boolean;
}) {
  const { t } = useTranslation();
  if (!connected)
    return (
      <ReaderStatusView kind="disconnected" message={t("workspace.terminal.hostDisconnected")} />
    );
  if (error)
    return (
      <ReaderStatusView
        kind="failed"
        message={describeFileReadError(error, t)}
        allowDownload={false}
        onRetry={retry}
        retrying={retrying}
      />
    );
  if (hasFile)
    return (
      <ReaderStatusView
        kind="unavailable"
        message="Could not read the complete file. Download it to open it."
      />
    );
  return <ReaderStatusView kind="loading" message={t("panels.file.loading")} />;
}

/** FilePane keys this owner to host, approved root and path. */
export function FileReaderPane({
  serverId,
  workspaceRoot,
  location,
  modeControl,
}: {
  serverId: string;
  workspaceRoot: string;
  location: WorkspaceFileLocation;
  /** A host-owned mode switch (RTF Preview / Source) shown in the reader toolbar. */
  modeControl?: ReactNode;
}) {
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const connected = useHostRuntimeIsConnected(serverId);
  const available = Boolean(client && connected);
  const liveUpdates = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.workspaceFileEditing === true,
  );
  const active = useRetainedPanelActive();
  const visible = useAppActivelyVisible();
  const target = resolveFilePreviewReadTarget({ path: location.path, workspaceRoot });
  const enabled = Boolean(available && target && active && visible);
  const live = useLiveFile({
    client,
    cwd: target?.cwd ?? null,
    path: target?.path ?? null,
    enabled,
    liveUpdates,
    maxBytes: FILE_READER_MAX_BYTES,
  });
  const file = useRetainedFile(live.file, !available || Boolean(live.error));
  const download = useFileDownload({ serverId, workspaceRoot });
  const fileName = location.path.split(/[\\/]/).at(-1) || "document";
  const onDownload = useCallback(
    () => download({ fileName, path: location.path }),
    [download, fileName, location.path],
  );
  if (!enabled && !file && available) return null;
  return (
    <ReaderPreferencesProvider>
      <ReaderChromeProvider
        sizeLabel={file ? formatReaderSize(file.size) : undefined}
        onDownload={onDownload}
        downloadDisabled={!available}
        modeControl={modeControl}
      >
        <View style={styles.container} testID="workspace-file-pane">
          <FileReaderBody
            file={file}
            fileName={fileName}
            available={available}
            enabled={enabled}
            live={live}
          />
        </View>
      </ReaderChromeProvider>
    </ReaderPreferencesProvider>
  );
}

function FileReaderBody({
  file,
  fileName,
  available,
  enabled,
  live,
}: {
  file: FileReadResult | null;
  fileName: string;
  available: boolean;
  enabled: boolean;
  live: ReturnType<typeof useLiveFile>;
}) {
  if (available && !live.error && completeFile(file))
    return <FileReaderPreview bytes={file.bytes} fileName={fileName} enabled={enabled} />;
  return (
    <>
      <ReaderToolbar />
      <FileReaderState
        connected={available}
        error={live.error}
        hasFile={Boolean(file)}
        retry={live.refresh}
        retrying={live.isRetrying}
      />
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
}));
