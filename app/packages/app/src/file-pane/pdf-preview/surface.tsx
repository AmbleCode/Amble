import { useMemo, useCallback } from "react";
import { StyleSheet } from "react-native-unistyles";
import { WebView } from "react-native-webview";
import { allowPdfDocument } from "./navigation";
import { usePreviewActivity } from "@/features/preview-lifecycle/preview-idle";

// Accept every scheme into this callback so WebView never delegates a rejected
// URL to the OS. The PDF canvas has no navigation or executable annotations.
const origins = ["*"];

export function PdfSurface({
  html,
  title,
  decorative = false,
  documentId,
  onDownload,
}: {
  html: string;
  title: string;
  decorative?: boolean;
  documentId: string;
  onDownload?: () => void;
}) {
  const activity = usePreviewActivity();
  const onMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      if (decorative) return;
      try {
        const data = JSON.parse(event.nativeEvent.data);
        if (data?.documentId !== documentId) return;
        if (data.type === "amble.preview.activity") activity();
        else if (data.type === "amble.pdf.download") onDownload?.();
      } catch {
        /* Ignore unrelated or malformed messages from the isolated document. */
      }
    },
    [activity, decorative, documentId, onDownload],
  );
  const source = useMemo(() => ({ html, baseUrl: "about:blank" }), [html]);
  return (
    <WebView
      testID="file-pdf-preview"
      accessibilityLabel={title}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? "no-hide-descendants" : "auto"}
      style={styles.frame}
      source={source}
      originWhitelist={origins}
      onShouldStartLoadWithRequest={allowPdfDocument}
      onMessage={onMessage}
      setSupportMultipleWindows={false}
      javaScriptCanOpenWindowsAutomatically={false}
      allowFileAccess={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      domStorageEnabled={false}
      thirdPartyCookiesEnabled={false}
      cacheEnabled={false}
      incognito
    />
  );
}

const styles = StyleSheet.create(() => ({ frame: { flex: 1 } }));
