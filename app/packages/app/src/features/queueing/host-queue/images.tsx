import type { ReactElement } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { AttachmentMetadata } from "@/attachments/types";
import { AttachmentThumbnail } from "@/components/attachment-pill";
import { useQueuedImages } from "./previews";

const THUMBNAIL_SIZE = 40;
const SHOWN = 4;

/** Small previews of a waiting message's images. */
export function ImageStrip({ images }: { images: readonly AttachmentMetadata[] }) {
  if (images.length === 0) return null;
  return (
    <View style={styles.strip} testID="queued-image-previews">
      {images.slice(0, SHOWN).map((image) => (
        <View key={image.id} style={styles.frame}>
          <AttachmentThumbnail metadata={image} size={THUMBNAIL_SIZE} />
        </View>
      ))}
    </View>
  );
}

/** The previews for a row of the host's queue, when this device queued it. */
export function QueuedImages({ messageId }: { messageId: string }): ReactElement | null {
  const images = useQueuedImages((state) => state.images.get(messageId));
  return images ? <ImageStrip images={images} /> : null;
}

const styles = StyleSheet.create((theme) => ({
  strip: { flexDirection: "row", gap: theme.spacing[1] },
  frame: { borderRadius: theme.borderRadius.md, overflow: "hidden" },
}));
