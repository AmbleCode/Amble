import { lazy, Suspense, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { ReaderHeader, ReaderStatusView } from "@/features/file-previews/reader-chrome";
import { SpreadsheetDownloadAction } from "./download-action";
import type { SpreadsheetEditorModel, SpreadsheetEditorState } from "./editor-model";

export interface SpreadsheetEditing {
  model: SpreadsheetEditorModel;
  state: SpreadsheetEditorState;
  enabled: boolean;
  onReload(): void;
}

const Viewer = lazy(() => import("./viewer"));

export function SpreadsheetPreview({
  bytes,
  filename,
  editing,
  decoderFilename,
}: {
  bytes: Uint8Array;
  filename: string;
  editing?: SpreadsheetEditing;
  decoderFilename?: string;
}) {
  const { t } = useTranslation();
  bytes = editing?.state.bytes ?? bytes;
  const [source, setSource] = useState(bytes);
  const [revision, setRevision] = useState(0);
  if (source !== bytes) {
    setSource(bytes);
    setRevision(revision + 1);
  }
  const downloadAction = useMemo(
    () => (
      <SpreadsheetDownloadAction
        key={`${filename}:${revision}`}
        bytes={bytes}
        filename={filename}
      />
    ),
    [bytes, filename, revision],
  );
  const loading = useMemo(
    () => (
      <View style={styles.loading}>
        <ReaderHeader format={filename.split(/[\\/]/).at(-1)} tools={downloadAction} />
        <ReaderStatusView kind="loading" message={t("panels.file.loading")} />
      </View>
    ),
    [downloadAction, filename, t],
  );
  return (
    <Suspense fallback={loading}>
      <Viewer
        key={editing ? filename : revision}
        bytes={bytes}
        filename={filename}
        downloadAction={downloadAction}
        editing={editing}
        decoderFilename={decoderFilename}
      />
    </Suspense>
  );
}

const styles = StyleSheet.create((theme) => ({
  loading: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
}));
