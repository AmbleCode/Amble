// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Image,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import { foregroundIconColorMapping } from "@/components/ui/icon-color";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";

const ThemedChevronLeft = withUnistyles(ChevronLeft);
const ThemedChevronRight = withUnistyles(ChevronRight);

/** Rounding slack: browsers report fractional scroll offsets. */
const EDGE_EPSILON = 1;
/** An arrow press keeps a slice of the previous view so the reader does not lose their place. */
const PAGE_FRACTION = 0.8;

function MediaImage({ url, onOpen }: { url: string; onOpen(url: string): void }) {
  const { t } = useTranslation();
  const source = useMemo(() => ({ uri: url }), [url]);
  const open = useCallback(() => onOpen(url), [onOpen, url]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={t("settings.plugins.gallery.details.openImage")}
      onPress={open}
      style={styles.media}
    >
      <Image source={source} style={styles.mediaImage} resizeMode="cover" />
    </PressHighlight>
  );
}

/**
 * The listing's screenshots in a row; one opens full size in the lightbox. Touch swipes the row,
 * and trackpads and shift+wheel scroll it natively. A plain vertical wheel stays with the page.
 * Desktop widths add arrow buttons, for a mouse without a horizontal wheel and for the keyboard.
 */
export function MediaStrip({ urls }: { urls: string[] }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [image, setImage] = useState<ImageLightboxSource | null>(null);
  const open = useCallback((uri: string) => setImage({ type: "uri", uri }), []);
  const close = useCallback(() => setImage(null), []);

  const scrollRef = useRef<ScrollView>(null);
  const [offset, setOffset] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setViewportWidth(event.nativeEvent.layout.width);
  }, []);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setOffset(event.nativeEvent.contentOffset.x);
  }, []);

  const maxOffset = Math.max(0, contentWidth - viewportWidth);
  const showArrows = isWeb && !compact && maxOffset > EDGE_EPSILON;
  const scrollByPage = useCallback(
    (direction: 1 | -1) => {
      const next = offset + direction * viewportWidth * PAGE_FRACTION;
      scrollRef.current?.scrollTo({ x: Math.min(maxOffset, Math.max(0, next)), animated: true });
    },
    [maxOffset, offset, viewportWidth],
  );
  const scrollBack = useCallback(() => scrollByPage(-1), [scrollByPage]);
  const scrollForward = useCallback(() => scrollByPage(1), [scrollByPage]);

  if (urls.length === 0) return null;
  return (
    <View style={styles.strip}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.row}
        onLayout={onLayout}
        onContentSizeChange={setContentWidth}
        onScroll={onScroll}
        scrollEventThrottle={16}
        testID="plugin-media-strip"
      >
        {urls.map((url) => (
          <MediaImage key={url} url={url} onOpen={open} />
        ))}
      </ScrollView>
      {showArrows ? (
        <View style={styles.arrows}>
          <ToolbarButton
            label={t("settings.plugins.gallery.details.previousImages")}
            onPress={scrollBack}
            disabled={offset <= EDGE_EPSILON}
            testID="plugin-media-previous"
          >
            <ThemedChevronLeft size={16} uniProps={foregroundIconColorMapping} />
          </ToolbarButton>
          <ToolbarButton
            label={t("settings.plugins.gallery.details.nextImages")}
            onPress={scrollForward}
            disabled={offset >= maxOffset - EDGE_EPSILON}
            testID="plugin-media-next"
          >
            <ThemedChevronRight size={16} uniProps={foregroundIconColorMapping} />
          </ToolbarButton>
        </View>
      ) : null}
      <AttachmentLightbox source={image} onClose={close} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  strip: { marginBottom: theme.spacing[6], gap: theme.spacing[1] },
  scroll: { flexGrow: 0 },
  row: { gap: theme.spacing[3] },
  arrows: { flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[1] },
  media: {
    height: 180,
    aspectRatio: 16 / 10,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    overflow: "hidden",
  },
  mediaImage: { width: "100%", height: "100%" },
}));
