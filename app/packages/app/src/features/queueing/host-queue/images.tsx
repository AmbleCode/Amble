import { useCallback, useMemo, useState, type ReactElement } from "react";
import { Image, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useAgentQueue } from "@/agent-queue";
import type { AttachmentMetadata } from "@/attachments/types";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import { AttachmentThumbnail } from "@/components/attachment-pill";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useQueuedImages } from "./previews";
import { useHostImages } from "./remote-images";

const THUMBNAIL_SIZE = 40;
const SHOWN = 4;
const NONE: readonly ImageLightboxSource[] = [];

function sourceKey(source: ImageLightboxSource): string {
  return source.type === "attachment" ? source.metadata.id : source.uri;
}

/** Small previews of a waiting message's images; each opens full size. */
export function ImageStrip({
  sources,
}: {
  sources: readonly ImageLightboxSource[];
}): ReactElement | null {
  const [open, setOpen] = useState<ImageLightboxSource | null>(null);
  const close = useCallback(() => setOpen(null), []);
  if (sources.length === 0) return null;
  return (
    <View style={styles.strip} testID="queued-image-previews">
      {sources.slice(0, SHOWN).map((source) => (
        <Thumbnail key={sourceKey(source)} source={source} onOpen={setOpen} />
      ))}
      <AttachmentLightbox source={open} onClose={close} />
    </View>
  );
}

function Thumbnail({
  source,
  onOpen,
}: {
  source: ImageLightboxSource;
  onOpen: (source: ImageLightboxSource) => void;
}): ReactElement {
  const { t } = useTranslation();
  const handlePress = useCallback(() => onOpen(source), [onOpen, source]);
  const uri = source.type === "uri" ? source.uri : null;
  const image = useMemo(() => (uri ? { uri } : null), [uri]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={t("heldQueue.openImage")}
      onPress={handlePress}
      style={styles.frame}
      highlightStyle={styles.pressed}
    >
      {source.type === "attachment" ? (
        <AttachmentThumbnail metadata={source.metadata} size={THUMBNAIL_SIZE} />
      ) : (
        <Image source={image!} style={styles.thumbnail} />
      )}
    </PressHighlight>
  );
}

export function attachmentSources(
  images: readonly AttachmentMetadata[],
): readonly ImageLightboxSource[] {
  return images.map((metadata) => ({ type: "attachment", metadata }));
}

/**
 * The previews for a row of the host's queue: this device's own files when it queued the message,
 * otherwise the host's copies. Hosts without `queuedMessageDetails` show the attachment count only.
 */
export function QueuedImages({
  serverId,
  agentId,
  messageId,
}: {
  serverId: string;
  agentId: string;
  messageId: string;
}): ReactElement | null {
  const local = useQueuedImages((state) => state.images.get(messageId));
  const { queue } = useAgentQueue(serverId, agentId);
  const client = useHostRuntimeClient(serverId);
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.queuedMessageDetails === true,
  );
  const hosted = queue.items
    .find((item) => item.id === messageId)
    ?.attachments?.filter(
      (attachment) => attachment.type === "uploaded_file" && attachment.role === "image",
    ).length;
  const uris = useHostImages(
    supported && !local ? client : null,
    { serverId, agentId, messageId },
    Math.min(hosted ?? 0, SHOWN),
  );
  const sources = useMemo(() => {
    if (local) return attachmentSources(local);
    return uris.length ? uris.map((uri): ImageLightboxSource => ({ type: "uri", uri })) : NONE;
  }, [local, uris]);
  return <ImageStrip sources={sources} />;
}

const styles = StyleSheet.create((theme) => ({
  pressed: { opacity: 0.7 },
  strip: { flexDirection: "row", gap: theme.spacing[1] },
  frame: { borderRadius: theme.borderRadius.md, overflow: "hidden" },
  thumbnail: { width: THUMBNAIL_SIZE, height: THUMBNAIL_SIZE },
}));
