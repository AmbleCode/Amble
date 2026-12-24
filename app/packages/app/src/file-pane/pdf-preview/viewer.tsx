import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { createPdfDocument, type PdfViewerTheme } from "./document";
import type { Theme } from "@/styles/theme";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { resolveLayoutValue } from "@/components/ui/control-sizing";
import { useIsCompactFormFactor } from "@/constants/layout";
import { pdfViewerRuntime } from "./runtime.gen";
import { PdfSurface } from "./surface";
import { isWeb } from "@/constants/platform";

function PdfViewerDocument({
  bytes,
  theme,
  thumbnail,
  onDownload,
}: {
  bytes: Uint8Array;
  theme: PdfViewerTheme;
  thumbnail: boolean;
  onDownload?: () => void;
}) {
  const { t } = useTranslation();
  const themeJson = JSON.stringify(theme);
  const documentId = useMemo(() => `${bytes.byteLength}-${Date.now()}-${Math.random()}`, [bytes]);
  const download = Boolean(onDownload);
  const html = useMemo(
    () =>
      createPdfDocument({
        bytes,
        thumbnail,
        documentId,
        download,
        print: isWeb,
        runtime: pdfViewerRuntime,
        labels: {
          previous: t("panels.file.pdf.previous"),
          next: t("panels.file.pdf.next"),
          page: t("panels.file.pdf.page"),
          zoom: t("panels.file.pdf.zoom"),
          zoomIn: t("panels.file.pdf.zoomIn"),
          zoomOut: t("panels.file.pdf.zoomOut"),
          fit: t("panels.file.pdf.fit"),
          options: t("panels.file.pdf.options"),
          continuous: t("panels.file.pdf.continuous"),
          single: t("panels.file.pdf.single"),
          download: t("panels.file.pdf.download"),
          print: t("panels.file.pdf.print"),
          preparingPrint: t("panels.file.pdf.preparingPrint"),
          printFailed: t("panels.file.pdf.printFailed"),
          loading: t("panels.file.loading"),
          failed: t("panels.file.pdf.failed"),
          password: t("panels.file.pdf.password"),
          unlock: t("panels.file.pdf.unlock"),
          wrongPassword: t("panels.file.pdf.wrongPassword"),
        },
        theme: JSON.parse(themeJson) as PdfViewerTheme,
      }),
    [bytes, t, themeJson, thumbnail, documentId, download],
  );
  return (
    <PdfSurface
      html={html}
      documentId={documentId}
      title={t("panels.file.pdf.title")}
      decorative={thumbnail}
      onDownload={onDownload}
    />
  );
}

const ThemedDocument = withUnistyles(PdfViewerDocument);
const viewerTheme = (compactLayout: boolean) => (theme: Theme) => ({
  theme: {
    background: theme.colors.surface0,
    foreground: theme.colors.foreground,
    muted: theme.colors.foregroundMuted,
    control: theme.colors.surface3,
    border: theme.colors.border,
    accent: theme.colors.accent,
    fontSize: theme.fontSize.base,
    spacing: theme.spacing[2],
    radius: theme.borderRadius.base,
    groupRadius: theme.borderRadius.lg,
    surface: theme.colors.surface1,
    highlight: theme.colors.interactionHighlight,
    disabled: theme.colors.foregroundExtraMuted,
    fontFamily: theme.fontFamily.ui,
    inset: theme.spacing[0.5],
    controlSize: resolveLayoutValue(CONTROL_HEIGHTS.sm, { compactLayout }),
    touchSize: resolveLayoutValue(CONTROL_HEIGHTS.md, { compactLayout }),
    iconSize: 16,
  },
});
export default function PdfViewer({
  bytes,
  thumbnail = false,
  onDownload,
}: {
  bytes: Uint8Array;
  thumbnail?: boolean;
  onDownload?: () => void;
}) {
  const compactLayout = useIsCompactFormFactor();
  const uniProps = useMemo(() => viewerTheme(compactLayout), [compactLayout]);
  return (
    <ThemedDocument
      bytes={bytes}
      thumbnail={thumbnail}
      onDownload={onDownload}
      uniProps={uniProps}
    />
  );
}
