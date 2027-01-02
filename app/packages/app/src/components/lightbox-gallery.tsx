// Moving between the pictures of one message or folder inside the image viewer: arrows,
// a count and thumbnails. Adapted from ImageGalleryViewer in Hermes Conduit
// (MIT, Copyright (c) 2026 kaishi00).
import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Image } from "expo-image";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useAttachmentPreviewUrl } from "@/attachments/use-attachment-preview-url";
import type { ImageLightboxSource } from "./attachment-lightbox";

export interface LightboxGallery {
  count: number;
  index: number;
  onIndex(index: number): void;
  /** Absent when showing small copies would mean reading every picture. */
  thumbnails?: readonly ImageLightboxSource[];
}

/** The next picture that way, or nothing past either end. */
export function galleryStep(gallery: LightboxGallery | undefined, step: 1 | -1): void {
  if (!gallery) return;
  const next = gallery.index + step;
  if (next >= 0 && next < gallery.count) gallery.onIndex(next);
}

/** A viewer's state over a list of pictures: which is shown, and how to move. */
export function useLightboxGallery(sources: readonly ImageLightboxSource[]) {
  const [index, setIndex] = useState<number | null>(null);
  const source = index === null ? null : (sources[index] ?? null);
  const close = useCallback(() => setIndex(null), []);
  const gallery = useMemo<LightboxGallery | undefined>(
    () =>
      index !== null && sources.length > 1
        ? { count: sources.length, index, onIndex: setIndex, thumbnails: sources }
        : undefined,
    [index, sources],
  );
  return { source, gallery, open: setIndex, close };
}

export function LightboxGalleryControls({ gallery }: { gallery: LightboxGallery }) {
  const { t } = useTranslation();
  const previous = useCallback(() => galleryStep(gallery, -1), [gallery]);
  const next = useCallback(() => galleryStep(gallery, 1), [gallery]);
  return (
    <View pointerEvents="box-none" style={styles.bar}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Previous picture")}
          disabled={gallery.index === 0}
          onPress={previous}
          style={styles.arrow}
          testID="lightbox-previous"
        >
          <ChevronLeft size={22} color={gallery.index === 0 ? DIM : BRIGHT} />
        </Pressable>
        <Text style={styles.count} testID="lightbox-count">
          {gallery.index + 1} / {gallery.count}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Next picture")}
          disabled={gallery.index === gallery.count - 1}
          onPress={next}
          style={styles.arrow}
          testID="lightbox-next"
        >
          <ChevronRight size={22} color={gallery.index === gallery.count - 1 ? DIM : BRIGHT} />
        </Pressable>
      </View>
      {gallery.thumbnails ? (
        <ScrollView horizontal style={styles.strip} contentContainerStyle={styles.thumbs}>
          {gallery.thumbnails.map((source, index) => (
            <Thumbnail
              // The list does not change while the viewer is open.
              // oxlint-disable-next-line react/no-array-index-key
              key={index}
              source={source}
              index={index}
              selected={index === gallery.index}
              onIndex={gallery.onIndex}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function Thumbnail({
  source,
  index,
  selected,
  onIndex,
}: {
  source: ImageLightboxSource;
  index: number;
  selected: boolean;
  onIndex(index: number): void;
}) {
  const preview = useAttachmentPreviewUrl(source.type === "attachment" ? source.metadata : null);
  let uri: string | null = null;
  if (source.type === "uri") uri = source.uri;
  else if (preview.status === "ready") uri = preview.url;
  const press = useCallback(() => onIndex(index), [index, onIndex]);
  const image = useMemo(() => (uri ? { uri } : null), [uri]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={String(index + 1)}
      accessibilityState={selected ? SELECTED : NOT_SELECTED}
      onPress={press}
      style={[styles.thumb, selected && styles.thumbSelected]}
      testID={`lightbox-thumbnail-${index}`}
    >
      {image ? <Image source={image} contentFit="cover" style={styles.thumbImage} /> : null}
    </Pressable>
  );
}

// The viewer's backdrop is dark in every theme.
const BRIGHT = "#ffffff";
const DIM = "#ffffff55";
const SELECTED = { selected: true };
const NOT_SELECTED = { selected: false };

const styles = StyleSheet.create((theme) => ({
  bar: { alignItems: "center", gap: theme.spacing[2], paddingBottom: theme.spacing[3] },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[4] },
  arrow: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  count: { color: BRIGHT, fontSize: theme.fontSize.sm },
  strip: { flexGrow: 0, maxWidth: "100%" },
  thumbs: { gap: theme.spacing[2], paddingHorizontal: theme.spacing[3] },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: theme.borderRadius.md,
    borderWidth: 2,
    borderColor: "transparent",
    overflow: "hidden",
  },
  thumbSelected: { borderColor: BRIGHT },
  thumbImage: { width: "100%", height: "100%" },
}));
