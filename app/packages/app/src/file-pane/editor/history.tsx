import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { FileCheckpoint, FileCheckpointRequest } from "@getpaseo/protocol/file-checkpoints";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { FileEditorModel } from "./model";

export function FileCheckpointHistory({
  client,
  cwd,
  path,
  model,
  refresh,
}: {
  client: Pick<DaemonClient, "fileCheckpoint">;
  cwd: string;
  path: string;
  model: FileEditorModel;
  refresh(): void;
}) {
  const { t } = useTranslation();
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<FileCheckpoint[]>([]);
  const [selected, setSelected] = useState<FileCheckpoint | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const request = useCallback(
    async (operation: FileCheckpointRequest["operation"]) => {
      setBusy(true);
      setError(null);
      try {
        const result = await client.fileCheckpoint({ cwd, path, operation });
        if (!active.current) return;
        if (result.status === "error") setError(result.code);
        else if (result.status === "conflict") {
          setError(
            "FILE_CHECKPOINT_CONFLICT: The host file changed. Review the current file before restoring.",
          );
          refresh();
        } else if (result.status === "listed") setEntries(result.checkpoints);
        else if (result.status === "read") {
          setSelected(result.checkpoint);
          setContent(result.content);
        } else {
          if (result.status === "restored") {
            refresh();
            setSelected(null);
            setContent(null);
          }
          const updated = await client.fileCheckpoint({ cwd, path, operation: { action: "list" } });
          if (active.current && updated.status === "listed") setEntries(updated.checkpoints);
        }
      } catch {
        if (active.current) setError("FILE_CHECKPOINT_UNAVAILABLE");
      } finally {
        if (active.current) setBusy(false);
      }
    },
    [client, cwd, path, refresh],
  );
  const toggle = useCallback(() => {
    setExpanded((value) => !value);
    if (!expanded) void request({ action: "list" });
  }, [expanded, request]);
  const create = useCallback(() => {
    const current = model.getSnapshot();
    if (current.modified || current.version.status !== "ready" || !current.version.revision) return;
    void request({ action: "create", expectedRevision: current.version.revision });
  }, [model, request]);
  const restore = useCallback(async () => {
    if (!selected) return;
    const current = model.getSnapshot();
    if (current.modified || current.version.status !== "ready" || !current.version.revision) return;
    const approved = await confirmDialog({
      title: t("Restore this file?"),
      message: t(
        "Replace this file with the selected checkpoint. A checkpoint of its current contents will be kept. Other files and running app state are unchanged.",
      ),
      confirmLabel: t("Restore file"),
      destructive: true,
    });
    if (!approved || !active.current || model.getSnapshot().modified) return;
    await request({
      action: "restore",
      checkpointId: selected.id,
      expectedRevision: current.version.revision,
    });
  }, [model, request, selected, t]);
  const restorePress = useCallback(() => {
    void restore();
  }, [restore]);
  const inspect = useCallback(
    (id: string) => {
      void request({ action: "read", checkpointId: id });
    },
    [request],
  );
  const canMutate =
    !busy &&
    !snapshot.modified &&
    snapshot.status === "clean" &&
    snapshot.version.status === "ready" &&
    !!snapshot.version.revision;
  return (
    <View style={styles.container}>
      <Button variant="outline" size="sm" onPress={toggle} disabled={busy}>
        {t("File checkpoints")}
      </Button>
      {expanded ? (
        <View style={styles.body}>
          <Text style={styles.label}>
            {t("Last 20 checkpoints for this file. Validation has not been run.")}
          </Text>
          <Button variant="outline" size="sm" disabled={!canMutate} onPress={create}>
            {t("Create checkpoint")}
          </Button>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {t(error)}
            </Text>
          ) : null}
          <ScrollView style={styles.history}>
            {entries.map((entry) => (
              <HistoryEntry key={entry.id} entry={entry} inspect={inspect} disabled={busy} />
            ))}
            {entries.length === 0 && !busy ? (
              <Text style={styles.label}>{t("No checkpoints yet.")}</Text>
            ) : null}
            {content !== null ? (
              <Text selectable style={styles.source}>
                {content}
              </Text>
            ) : null}
          </ScrollView>
          {selected ? (
            <Button variant="outline" size="sm" disabled={!canMutate} onPress={restorePress}>
              {t("Restore selected checkpoint")}
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
function HistoryEntry({
  entry,
  inspect,
  disabled,
}: {
  entry: FileCheckpoint;
  inspect(id: string): void;
  disabled: boolean;
}) {
  const press = useCallback(() => inspect(entry.id), [entry.id, inspect]);
  return (
    <Button variant="outline" size="sm" onPress={press} disabled={disabled}>
      {new Date(entry.createdAt).toLocaleString()} · {entry.action}
    </Button>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { padding: theme.spacing[2], gap: theme.spacing[2] },
  body: { gap: theme.spacing[2] },
  history: { maxHeight: 240 },
  label: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  source: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
}));
