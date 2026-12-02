import { lazy, Suspense, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { Theme } from "@/styles/theme";

const Viewer = lazy(() => import("./viewer"));
const ThemedSpinner = withUnistyles(LoadingSpinner);
const spinnerColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function PdfLoading() {
  const { t } = useTranslation();
  return (
    <View style={styles.state}>
      <ThemedSpinner uniProps={spinnerColor} />
      <Text style={styles.text}>{t("panels.file.loading")}</Text>
    </View>
  );
}

export function FilePdfPreview({
  bytes,
  size,
  thumbnail = false,
  onDownload,
}: {
  bytes: Uint8Array;
  size: number;
  thumbnail?: boolean;
  onDownload?: () => void;
}) {
  const { t } = useTranslation();
  const loading = useMemo(() => <PdfLoading />, []);
  if (bytes.byteLength !== size) {
    return (
      <View style={styles.state}>
        <Text style={styles.text}>{t("panels.file.pdf.unavailable")}</Text>
      </View>
    );
  }
  return (
    <Suspense fallback={loading}>
      <Viewer bytes={bytes} thumbnail={thumbnail} onDownload={onDownload} />
    </Suspense>
  );
}

const styles = StyleSheet.create((theme) => ({
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[4],
    gap: theme.spacing[2],
  },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
