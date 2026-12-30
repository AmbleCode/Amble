import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import Bookmark from "lucide-react-native/icons/bookmark";
import { ARTIFACT_NOTE_MAX } from "@getpaseo/protocol/artifacts";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { sanitizeImageForSend } from "@/attachments/image-sanitizer";
import { getAttachmentStore } from "@/attachments/store";
import type { AttachmentMetadata } from "@/attachments/types";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useHostRouteServerId } from "@/navigation/host-route-context";
import { keepPicture, parsePictureDataUrl, type KeepOutcome, type Picture } from "./kept-picture";
import { createArtifactsPorts } from "./ports";

async function readAddress(url: string): Promise<Picture> {
  const inline = parsePictureDataUrl(url);
  if (inline) return inline;
  const blob = await (await fetch(url)).blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(blob);
  });
  const picture = parsePictureDataUrl(dataUrl);
  if (!picture) throw new Error("ARTIFACT_KEEP_UNREADABLE");
  return picture;
}

async function readAttachment(attachment: AttachmentMetadata): Promise<Picture> {
  const store = await getAttachmentStore();
  return { mimeType: attachment.mimeType, data: await store.encodeBase64({ attachment }) };
}

/**
 * "Keep" for the picture viewer: a copy with your own note in the Artifacts library of the
 * computer this screen belongs to. No action where that computer offers no artifacts.
 */
export function useKeepPicture({
  attachment,
  url,
}: {
  attachment: AttachmentMetadata | null;
  url: string | null;
}) {
  const { t } = useTranslation();
  const serverId = useHostRouteServerId();
  const ports = useMemo(() => (serverId ? createArtifactsPorts(serverId) : null), [serverId]);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<KeepOutcome | null>(null);

  useEffect(() => {
    setEditing(false);
    setNote("");
    setOutcome(null);
  }, [url]);

  const open = useCallback(() => {
    setOutcome(null);
    setEditing(true);
  }, []);
  const close = useCallback(() => setEditing(false), []);
  const save = useCallback(async () => {
    if (!ports || !url) return;
    setSaving(true);
    const result = await keepPicture({
      ports,
      read: () => (attachment ? readAttachment(attachment) : readAddress(url)),
      shrink: sanitizeImageForSend,
      title: attachment?.fileName || t("Picture"),
      note,
    });
    setSaving(false);
    setOutcome(result);
    if (result.ok) setEditing(false);
  }, [attachment, note, ports, t, url]);
  const handleSave = useCallback(() => void save(), [save]);

  const supported = !!url && !!ports?.supports();
  const action = useMemo(
    () =>
      supported
        ? {
            icon: Bookmark,
            label: t("Keep a copy"),
            onPress: open,
            testID: "attachment-lightbox-keep",
          }
        : null,
    [open, supported, t],
  );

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
          testID="attachment-lightbox-keep-note"
        />
        {outcome && !outcome.ok ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {outcome.message ?? t("Unable to keep this picture.")} ({outcome.code})
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <Button variant="ghost" size="sm" onPress={close}>
            {t("Cancel")}
          </Button>
          <Button
            size="sm"
            loading={saving}
            onPress={handleSave}
            testID="attachment-lightbox-keep-save"
          >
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
  return { action, panel };
}

const styles = StyleSheet.create((theme) => ({
  panel: {
    position: "absolute",
    top: theme.spacing[12],
    alignSelf: "center",
    width: "90%",
    maxWidth: 420,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  buttons: { flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[2] },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  done: { color: theme.colors.foreground, fontSize: theme.fontSize.base, textAlign: "center" },
}));
