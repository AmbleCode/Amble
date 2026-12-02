import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Buffer } from "buffer";
import type { DaemonClient, FileReadResult } from "@getpaseo/client/internal/daemon-client";
import { usePublishPanelInstanceAttributes } from "@/panels/panel-instance-attributes";
import { SpreadsheetEditorModel } from "./editor-model";
import { SpreadsheetPreview } from "./preview";
import { readSpreadsheet } from "./model";

export function EditableSpreadsheetPreview({
  file,
  filename,
  client,
  cwd,
  path,
  enabled,
  onReload,
}: {
  file: FileReadResult;
  filename: string;
  client: DaemonClient;
  cwd: string;
  path: string;
  enabled: boolean;
  onReload(): void;
}) {
  const valid = useMemo(() => {
    try {
      readSpreadsheet(file.bytes, filename);
      return true;
    } catch {
      return false;
    }
  }, [file.bytes, filename]);
  return valid ? (
    <EditableWorkbook
      file={file}
      filename={filename}
      client={client}
      cwd={cwd}
      path={path}
      enabled={enabled}
      onReload={onReload}
    />
  ) : (
    <SpreadsheetPreview bytes={file.bytes} filename={filename} />
  );
}

function EditableWorkbook({
  file,
  filename,
  client,
  cwd,
  path,
  enabled,
  onReload,
}: {
  file: FileReadResult;
  filename: string;
  client: DaemonClient;
  cwd: string;
  path: string;
  enabled: boolean;
  onReload(): void;
}) {
  const session = useMemo(
    () => ({
      write: (bytes: Uint8Array, baseline: FileReadResult) =>
        client.writeFile({
          cwd,
          path,
          content: Buffer.from(bytes).toString("base64"),
          contentEncoding: "xlsx-base64",
          expectedModifiedAt: baseline.modifiedAt,
          expectedRevision: baseline.revision,
        }),
    }),
    [client, cwd, path],
  );
  const [model] = useState(() => new SpreadsheetEditorModel(file, filename, session));
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  useEffect(() => {
    model.setSession(session, enabled);
  }, [model, session, enabled]);
  useEffect(() => {
    model.observe(file);
  }, [model, file]);
  useEffect(() => () => model.dispose(), [model]);
  usePublishPanelInstanceAttributes({ modified: state.modified });
  const reload = useCallback(() => {
    model.reload(file);
    onReload();
  }, [file, model, onReload]);
  const editing = useMemo(
    () => ({ model, state, enabled, onReload: reload }),
    [model, state, enabled, reload],
  );
  return <SpreadsheetPreview bytes={file.bytes} filename={filename} editing={editing} />;
}
