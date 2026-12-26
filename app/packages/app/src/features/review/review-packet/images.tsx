import { useCallback, useMemo } from "react";
import { Image, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import CheckSquare from "lucide-react-native/icons/square-check-big";
import Square from "lucide-react-native/icons/square";
import ZoomIn from "lucide-react-native/icons/zoom-in";
import { PressHighlight } from "@/components/ui/press-highlight";
import { AttachmentThumbnail } from "@/components/attachment-pill";
import type { ImageLightboxSource } from "@/components/attachment-lightbox";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { SPACING } from "@/styles/theme";
import type { ReviewScreenshot } from "./model";
import { styles } from "./styles";

export function retainImageSelection(
  previous: readonly string[],
  images: readonly ReviewScreenshot[],
) {
  const ids = new Set(images.map((image) => image.id));
  const current = previous.filter((id) => ids.has(id));
  return current.length === previous.length ? previous : current;
}
interface ImagesProps {
  showHeading?: boolean;
  images: readonly ReviewScreenshot[];
  selected: readonly string[];
  visible: boolean;
  exporting: boolean;
  onToggle(id: string): void;
  onPreview(source: ImageLightboxSource): void;
}
export function ReviewImages(props: ImagesProps) {
  const { t } = useTranslation();
  const { images, selected, visible, exporting, onToggle, onPreview } = props;
  const labelCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const image of images) counts.set(image.label, (counts.get(image.label) ?? 0) + 1);
    return counts;
  }, [images]);
  return (
    <View style={styles.section}>
      {props.showHeading !== false ? (
        <Text style={styles.heading}>{t("reviewPacket.screenshots")}</Text>
      ) : null}
      {images.length ? (
        <>
          <Text style={styles.body}>{t("reviewPacket.imageLimit")}</Text>
          <Text style={styles.body}>{t("reviewPacket.listLimit")}</Text>
        </>
      ) : (
        <Text style={styles.body}>{t("reviewPacket.noScreenshots")}</Text>
      )}
      <View style={styles.imageGrid}>
        {images.slice(0, 40).map((image, index) => (
          <ReviewImageRow
            key={image.id}
            image={image}
            index={index}
            name={
              (labelCounts.get(image.label) ?? 0) > 1
                ? t("reviewPacket.imageName", { name: image.label, number: index + 1 })
                : image.label
            }
            selected={selected.includes(image.id)}
            disabled={exporting || (!selected.includes(image.id) && selected.length >= 8)}
            visible={visible}
            onToggle={onToggle}
            onPreview={onPreview}
          />
        ))}
      </View>
    </View>
  );
}
function ReviewImageRow({
  image,
  index,
  name,
  selected,
  disabled,
  visible,
  onToggle,
  onPreview,
}: {
  image: ReviewScreenshot;
  index: number;
  name: string;
  selected: boolean;
  disabled: boolean;
  visible: boolean;
  onToggle(id: string): void;
  onPreview(source: ImageLightboxSource): void;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const state = useMemo(() => ({ selected }), [selected]);
  const toggle = useCallback(() => onToggle(image.id), [image.id, onToggle]);
  return (
    <View
      style={[styles.imageRow, selected && styles.imageSelected]}
      testID={`review-image-card-${image.id}`}
    >
      <View style={styles.imageHeader}>
        <Text style={styles.resultName}>
          {index + 1}. {image.label}
        </Text>
        <Button
          size={size}
          disabled={disabled}
          variant={selected ? "secondary" : "outline"}
          leftIcon={selected ? CheckSquare : Square}
          accessibilityLabel={t("reviewPacket.select", { name })}
          accessibilityState={state}
          onPress={toggle}
        >
          {t(selected ? "reviewPacket.selected" : "reviewPacket.include")}
        </Button>
      </View>
      <View style={styles.imageDetails}>
        {visible ? <ScreenshotPreview image={image} name={name} onOpen={onPreview} /> : null}
        <View style={styles.imageCopy}>
          {image.capturedAt ? (
            <Text style={styles.body}>{new Date(image.capturedAt).toLocaleString()}</Text>
          ) : null}
          {image.annotation ? <Text style={styles.body}>{image.annotation}</Text> : null}
        </View>
      </View>
    </View>
  );
}
function ScreenshotPreview({
  image,
  name,
  onOpen,
}: {
  image: ReviewScreenshot;
  name: string;
  onOpen(source: ImageLightboxSource): void;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const metadata = image.metadata;
  const allowedMetadata =
    metadata &&
    (metadata.mimeType === "image/png" || metadata.mimeType === "image/jpeg") &&
    metadata.byteSize &&
    metadata.byteSize <= 8_000_000;
  const allowedData =
    image.dataUri &&
    image.dataUri.length <= 10_666_732 &&
    /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image.dataUri);
  const source = useMemo<ImageLightboxSource | null>(() => {
    if (allowedMetadata && metadata) return { type: "attachment", metadata };
    if (allowedData && image.dataUri) return { type: "uri", uri: image.dataUri };
    return null;
  }, [allowedMetadata, metadata, allowedData, image.dataUri]);
  const inlineSource = useMemo(
    () => ({ uri: allowedData ? image.dataUri! : "" }),
    [allowedData, image.dataUri],
  );
  const open = useCallback(() => {
    if (source) onOpen(source);
  }, [source, onOpen]);
  if (!source) return <Text style={styles.body}>{t("reviewPacket.previewUnavailable")}</Text>;
  return (
    <View style={styles.imagePreview}>
      <PressHighlight
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={t("reviewPacket.openImage", {
          defaultValue: "Open image {{name}}",
          name,
        })}
        testID={`review-image-preview-${image.id}`}
      >
        {allowedMetadata ? (
          <AttachmentThumbnail
            metadata={metadata}
            size={size === "md" ? SPACING[32] : SPACING[24] * 2}
          />
        ) : (
          <Image
            source={inlineSource}
            style={[styles.thumbnail, size === "md" && styles.thumbnailCompact]}
            accessibilityLabel={name}
          />
        )}
      </PressHighlight>
      <Button
        variant="outline"
        size={size}
        style={styles.imageOpen}
        textStyle={styles.actionText}
        leftIcon={ZoomIn}
        onPress={open}
      >
        {t("reviewPacket.viewImage", { name })}
      </Button>
    </View>
  );
}
