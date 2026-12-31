import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import {
  ARTIFACT_NOTE_MAX,
  type ArtifactsAction,
  type KeptFile,
} from "@getpaseo/protocol/artifacts";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { AgentArtifactUploadSheet } from "@/features/agent-session/agent-artifacts/upload-viewer";
import { sendArtifactsAction } from "@/features/agent-session/artifacts/client";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { PublishedHost } from "./published";
import { useArtifactPreferences } from "./preferences";

/** The files each computer keeps for you, listed above the rest. Search covers name and note. */
export function KeptSection({ hosts }: { hosts: readonly PublishedHost[] }) {
  return (
    <>
      {hosts.map((host) =>
        host.connected && !host.denied && host.ports.supportsKeptFiles?.() ? (
          <KeptHost key={`${host.serverId}:${host.connection}`} host={host} />
        ) : null,
      )}
    </>
  );
}

function KeptHost({ host }: { host: PublishedHost }) {
  const { t } = useTranslation();
  const query = useArtifactPreferences((state) => state.filters.query);
  const [files, setFiles] = useState<readonly KeptFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [viewed, setViewed] = useState<KeptFile | null>(null);
  const { ports } = host;

  const send = useCallback(
    async (action: ArtifactsAction) => {
      const result = await sendArtifactsAction(ports, action);
      if (result?.kind === "kept") {
        setFiles(result.files);
        setError(null);
        return true;
      }
      setError(
        result?.kind === "error"
          ? `${result.message} (${result.code})`
          : `${t("Unable to reach the kept files.")} (ARTIFACT_KEEP_NO_REPLY)`,
      );
      return false;
    },
    [ports, t],
  );
  useEffect(() => {
    void send({ op: "kept.list" });
  }, [send]);

  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const shown = files.filter((file) => {
    const text = `${file.fileName} ${file.note ?? ""} ${host.serverName}`.toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
  const close = useCallback(() => setViewed(null), []);
  const artifact = useMemo(
    () =>
      viewed
        ? {
            kind: "file" as const,
            id: viewed.id,
            label: viewed.fileName,
            mimeType: viewed.mimeType,
            path: viewed.path,
            byteSize: viewed.size,
          }
        : null,
    [viewed],
  );
  if (shown.length === 0 && !error) return null;
  return (
    <View style={styles.section} testID="artifacts-kept">
      <Text accessibilityRole="header" style={styles.title}>
        {t("Kept files")} · {host.serverName}
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {shown.map((file) => (
        <KeptRow key={file.id} file={file} send={send} onOpen={setViewed} />
      ))}
      {artifact ? (
        <AgentArtifactUploadSheet serverId={host.serverId} artifact={artifact} onClose={close} />
      ) : null}
    </View>
  );
}

function KeptRow({
  file,
  send,
  onOpen,
}: {
  file: KeptFile;
  send: (action: ArtifactsAction) => Promise<boolean>;
  onOpen: (file: KeptFile) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const open = useCallback(() => onOpen(file), [file, onOpen]);
  const edit = useCallback(() => setDraft(file.note ?? ""), [file.note]);
  const save = useCallback(async () => {
    if (draft === null) return;
    if (await send({ op: "kept.note", fileId: file.id, note: draft })) setDraft(null);
  }, [draft, file.id, send]);
  const handleSave = useCallback(() => void save(), [save]);
  const remove = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("Delete this kept file?"),
      message: file.fileName,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) await send({ op: "kept.remove", fileId: file.id });
  }, [file.fileName, file.id, send, t]);
  const handleRemove = useCallback(() => void remove(), [remove]);
  return (
    <View style={styles.row}>
      <View style={styles.identity}>
        <Text numberOfLines={1} style={styles.name}>
          {file.fileName}
        </Text>
        {draft === null && file.note ? <Text style={styles.note}>{file.note}</Text> : null}
        {draft !== null ? (
          <FormTextInput
            accessibilityLabel={t("Note")}
            initialValue={draft}
            onChangeText={setDraft}
            maxLength={ARTIFACT_NOTE_MAX}
            size="sm"
            autoFocus
          />
        ) : null}
      </View>
      <Button variant="secondary" size="sm" onPress={open}>
        {t("Open")}
      </Button>
      <Button variant="ghost" size="sm" onPress={draft === null ? edit : handleSave}>
        {draft === null ? t("Note") : t("Keep")}
      </Button>
      <Button variant="ghost" size="sm" onPress={handleRemove}>
        {t("Delete")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2], paddingVertical: theme.spacing[2] },
  title: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  identity: { flex: 1, minWidth: 160, gap: theme.spacing[1] },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
