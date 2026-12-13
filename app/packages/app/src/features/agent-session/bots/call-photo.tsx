// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Camera } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { useImageAttachmentPicker } from "@/hooks/use-image-attachment-picker";
import { useVoiceOptional } from "@/contexts/voice-context";

import { readLiveCallPhoto } from "@/features/voice/live-call/live-call-photo";

type Voice = NonNullable<ReturnType<typeof useVoiceOptional>>;

/**
 * Shows a live call a still photo ("what am I looking at?"). Only a live call takes one: the
 * classic call sends the words to the agent, and a provider that documents no picture input
 * says so instead of pretending it saw the photo.
 */
export function CallPhotoButton({ voice, compact }: { voice: Voice; compact: boolean }) {
  const { t } = useTranslation();
  const picker = useImageAttachmentPicker();
  const [busy, setBusy] = useState(false);

  const showPhoto = useCallback(async () => {
    setBusy(true);
    try {
      const picked = await picker.pickImages();
      const first = picked?.[0];
      if (!first) return;
      const photo = await readLiveCallPhoto(first);
      await voice.sendLiveImage(photo.image, photo.mimeType);
    } catch (cause) {
      console.warn("[CallPhoto] The photo could not be sent", {
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      setBusy(false);
    }
  }, [picker, voice]);

  const diameter = compact ? 48 : 56;
  // Labelled like the other round controls in the call dock.
  return (
    <View style={styles.dockItem}>
      <Button
        size="md"
        variant="secondary"
        leftIcon={Camera}
        accessibilityLabel={t("Show a photo")}
        disabled={busy}
        onPress={() => {
          void showPhoto();
        }}
        testID="bot-call-photo"
        style={{ width: diameter, height: diameter, borderRadius: diameter }}
      />
      <Text style={styles.dockLabel}>{t("Photo")}</Text>
    </View>
  );
}

/** The line under the stage when the provider takes no photo. */
export function CallPhotoNote({ voice }: { voice: Voice }) {
  const { t } = useTranslation();
  if (!voice.livePhotoIgnored) return null;
  return (
    <Text style={styles.note} testID="bot-call-photo-ignored">
      {t("This provider cannot see photos on a call.")}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  dockItem: { alignItems: "center", gap: theme.spacing[1] },
  dockLabel: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
    paddingHorizontal: theme.spacing[4],
  },
}));
