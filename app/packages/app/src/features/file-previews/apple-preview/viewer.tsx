import { lazy, useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { ReaderHeader, ReaderStatusView } from "@/features/file-previews/reader-chrome";
import { ZoomableImage } from "@/components/zoomable-viewport/image";
import { AppleLayoutReader } from "./layout/reader";
import { appleText } from "./strings";
import { decodeAppleDocument, type AppleDocument } from "./model";
import { ApplePreviewError } from "./errors";
const FilePdfPreview = lazy(async () => ({
  default: (await import("@/file-pane/pdf-preview")).FilePdfPreview,
}));

function base64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += 12288) {
    let chunk = "";
    for (let i = start; i < Math.min(start + 12288, bytes.length); i += 3) {
      const value = bytes[i] * 65536 + (bytes[i + 1] ?? 0) * 256 + (bytes[i + 2] ?? 0);
      chunk +=
        alphabet[value >>> 18] +
        alphabet[(value >>> 12) & 63] +
        (i + 1 < bytes.length ? alphabet[(value >>> 6) & 63] : "=") +
        (i + 2 < bytes.length ? alphabet[value & 63] : "=");
    }
    chunks.push(chunk);
  }
  return chunks.join("");
}
const messages = {
  APPLE_LOAD_FAILED:
    "Unable to read this Apple document. Open it in Pages or Keynote and export a PDF.",
  APPLE_TOO_LARGE:
    "This document exceeds the preview limits. Export a smaller PDF to view it here.",
  APPLE_ENCRYPTED: "Password-protected Apple documents need to be opened in Pages or Keynote.",
  APPLE_UNSUPPORTED:
    "This Apple document version has no readable preview or supported text. Export a PDF from Pages or Keynote.",
};
type PreviewResult =
  | { document: AppleDocument; uri: string | null }
  | { error: ApplePreviewError["code"] };
export default function AppleViewer({
  bytes,
  fileName,
  enabled,
}: {
  bytes: Uint8Array;
  fileName: string;
  enabled: boolean;
}) {
  const { t } = useTranslation();
  const format = fileName.toLowerCase().endsWith(".key") ? "Keynote" : "Pages";
  const [disclosed, setDisclosed] = useState(false);
  const toggleDisclosure = useCallback(() => setDisclosed((value) => !value), []);
  const [failedImage, setFailedImage] = useState(false);
  const [result, setResult] = useState<PreviewResult | null>(null);
  const disclosure = useMemo(
    () => ({ expanded: disclosed, onToggle: toggleDisclosure }),
    [disclosed, toggleDisclosure],
  );
  const imageSize = useMemo(
    () =>
      result && "document" in result && result.document.kind === "image"
        ? { width: result.document.width, height: result.document.height }
        : undefined,
    [result],
  );
  const failImage = useCallback(() => setFailedImage(true), []);
  useEffect(() => {
    // Public preview keys this component to source content. Hiding keeps trusted
    // state mounted; a decoder that has not started waits for an active view.
    if (!enabled || result) return;
    try {
      const document = decodeAppleDocument(bytes, fileName);
      setResult({
        document,
        uri:
          document.kind === "image"
            ? `data:${document.mime};base64,${base64(document.bytes)}`
            : null,
      });
    } catch (error) {
      setResult({
        error: error instanceof ApplePreviewError ? error.code : ("APPLE_LOAD_FAILED" as const),
      });
    }
  }, [bytes, fileName, enabled, result]);
  // Retain the text owner while it renders no hidden document DOM.
  if (result && "document" in result && result.document.kind === "text")
    return (
      <AppleLayoutReader
        bytes={bytes}
        fileName={fileName}
        paragraphs={result.document.paragraphs}
        enabled={enabled}
        format={format}
      />
    );
  if (!enabled) return null;
  if (!result)
    return (
      <View style={styles.root}>
        <ReaderHeader format={format} />
        <ReaderStatusView kind="loading" message={appleText(t, "apple.loading")} />
      </View>
    );
  if ("error" in result || failedImage) {
    const code = "error" in result ? result.error : "APPLE_LOAD_FAILED";
    return (
      <View style={styles.root}>
        <ReaderHeader format={format} />
        <ReaderStatusView kind="failed" message={messages[code]} code={code} />
      </View>
    );
  }
  const document = result.document;
  if (document.kind === "pdf")
    return (
      <View style={styles.root}>
        <ReaderHeader
          format={format}
          fidelityKind="saved-preview"
          fidelityDetails={appleText(t, "apple.saved")}
          disclosure={disclosure}
        />
        <FilePdfPreview bytes={document.bytes} size={document.bytes.length} />
      </View>
    );
  if (document.kind !== "image") return null;
  return (
    <View style={styles.root}>
      <ReaderHeader
        format={format}
        fidelityKind="saved-thumbnail"
        fidelityDetails={appleText(t, "apple.thumbnail")}
        disclosure={disclosure}
      />
      <ZoomableImage
        uri={result.uri ?? ""}
        contentSize={imageSize}
        accessibilityLabel={appleText(t, "apple.image.label")}
        onError={failImage}
      />
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: theme.colors.surface0 },
}));
