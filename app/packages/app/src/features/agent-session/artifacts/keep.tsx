import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { ARTIFACT_NOTE_MAX } from "@getpaseo/protocol/artifacts";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { keepFile, type KeepOutcome, type KeepSource, type Upload } from "./kept-file";
import { createArtifactsPorts } from "./ports";

/**
 * "Keep a copy" with your own note, on the computer the file belongs to. `supported` is false
 * where that computer cannot keep files.
 */
export function useKeepFile({
  serverId,
  identity,
  fileName,
  mimeType,
  load,
}: {
  serverId: string | null;
  /** Changes when another file is shown, which closes the note field. */
  identity: string;
  fileName: string;
  mimeType: string;
  load: () => Promise<KeepSource>;
}) {
  const { t } = useTranslation();
  const supported = useSessionStore(
    (state) =>
      !!serverId && state.sessions[serverId]?.serverInfo?.features?.artifactKeptFiles === true,
  );
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<KeepOutcome | null>(null);

  useEffect(() => {
    setEditing(false);
    setNote("");
    setOutcome(null);
  }, [identity]);

  const open = useCallback(() => {
    setOutcome(null);
    setEditing(true);
  }, []);
  const close = useCallback(() => setEditing(false), []);
  const save = useCallback(async () => {
    const client = serverId ? getHostRuntimeStore().getSnapshot(serverId)?.client : null;
    if (!serverId || !client) return;
    setSaving(true);
    const upload: Upload = (input) => client.uploadFile(input);
    const ports = createArtifactsPorts(serverId);
    const result = await keepFile({ ports, upload, load, fileName, mimeType, note });
    setSaving(false);
    setOutcome(result);
    if (result.ok) setEditing(false);
  }, [fileName, load, mimeType, note, serverId]);
  const handleSave = useCallback(() => void save(), [save]);

  let panel = null;
  if (editing) {
    panel = (
      <View style={styles.panel}>
        <FormTextInput
          accessibilityLabel={t("Note")}
          placeholder={t("Note")}
          initialValue={note}
          onChangeText={setNote}
          maxLength={ARTIFACT_NOTE_MAX}
          size="sm"
          autoFocus
          testID="keep-file-note"
        />
        {outcome && !outcome.ok ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {outcome.message ?? t("Unable to keep this file.")} ({outcome.code})
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <Button variant="ghost" size="sm" onPress={close}>
            {t("Cancel")}
          </Button>
          <Button size="sm" loading={saving} onPress={handleSave} testID="keep-file-save">
            {t("Keep")}
          </Button>
        </View>
      </View>
    );
  } else if (outcome?.ok) {
    panel = (
      <View style={styles.panel}>
        <Text accessibilityLiveRegion="polite" style={styles.done}>
          {t("Kept in Artifacts")}
        </Text>
      </View>
    );
  }
  return { supported, open, panel };
}

const styles = StyleSheet.create((theme) => ({
  panel: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  buttons: { flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[2] },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  done: { color: theme.colors.foreground, fontSize: theme.fontSize.base, textAlign: "center" },
}));
