import { lazy, Suspense, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet, UnistylesRuntime, withUnistyles } from "react-native-unistyles";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  ReaderPreferencesProvider,
  ReaderToolbar,
  ReaderStatusView,
  useReaderPreferences,
} from "@/features/file-previews/reader-chrome";
import { fileReaderKind, fileReaderName } from "./formats";
import type { Theme } from "@/styles/theme";
const ThemedSpinner = withUnistyles(LoadingSpinner);
const spinnerColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const OfficePreview = lazy(() =>
  import("@/features/file-previews/office-preview").then((module) => ({
    default: module.OfficePreview,
  })),
);
const ApplePreview = lazy(() =>
  import("@/features/file-previews/apple-preview").then((module) => ({
    default: module.ApplePreview,
  })),
);
const EbookPreview = lazy(() =>
  import("@/features/file-previews/ebook-preview").then((module) => ({
    default: module.EbookPreview,
  })),
);
const ArchivePreview = lazy(() =>
  import("@/features/file-previews/archive-preview").then((module) => ({
    default: module.ArchivePreview,
  })),
);
const readers = {
  office: OfficePreview,
  apple: ApplePreview,
  ebook: EbookPreview,
  archive: ArchivePreview,
};

function ReaderLoading() {
  return (
    <View style={styles.container}>
      <ReaderToolbar />
      <View accessibilityLabel="Loading file reader" accessibilityRole="progressbar">
        <ThemedSpinner
          color={UnistylesRuntime.getTheme().colors.foregroundMuted}
          uniProps={spinnerColor}
        />
      </View>
    </View>
  );
}

/** Hosts that mount their own preferences (the file pane) keep them; others get session state. */
function EnsureReaderPreferences({ children }: { children: ReactNode }) {
  const preferences = useReaderPreferences();
  if (preferences.provided) return children;
  return <ReaderPreferencesProvider>{children}</ReaderPreferencesProvider>;
}

export function FileReaderPreview({
  bytes,
  fileName,
  mimeType,
  enabled = true,
}: {
  bytes: Uint8Array;
  fileName: string;
  mimeType?: string;
  enabled?: boolean;
}) {
  const kind = fileReaderKind(fileName, mimeType);
  const props = { bytes, fileName: fileReaderName(fileName, mimeType), enabled };
  const SelectedReader = kind ? readers[kind] : null;
  const loading = useMemo(() => <ReaderLoading />, []);
  return (
    <View style={styles.container} testID="file-reader-preview">
      {SelectedReader ? (
        <Suspense fallback={loading}>
          <EnsureReaderPreferences>
            <SelectedReader {...props} />
          </EnsureReaderPreferences>
        </Suspense>
      ) : (
        <>
          <ReaderToolbar />
          <ReaderStatusView kind="unavailable" />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
}));
