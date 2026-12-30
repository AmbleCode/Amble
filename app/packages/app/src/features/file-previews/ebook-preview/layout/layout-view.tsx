import { memo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ReaderStatusView } from "@/features/file-previews/reader-chrome";
import { ebookText } from "../strings";
import { LayoutFrame } from "./frame";
import { BookBar } from "./book-bar";
import type { LayoutFrameProps } from "./frame-props";
import type { LayoutState } from "./use-chapter-layout";

/**
 * Layout presentation of one chapter. Loading and failure are stated; a failure never falls back
 * to text on its own. The person chooses Reading explicitly, and Retry runs the preparation again.
 */
export const LayoutView = memo(function LayoutView({
  state,
  width,
  onRetry,
  onUseReading,
  enabled,
  sourceId,
  positions,
  isCurrent,
  leading,
}: {
  state: LayoutState;
  width: number;
  onRetry(): void;
  onUseReading(): void;
} & Pick<LayoutFrameProps, "enabled" | "sourceId" | "positions" | "isCurrent" | "leading">) {
  const { t } = useTranslation();
  if (!enabled && state.status !== "ready") return null;
  if (state.status === "loading")
    return (
      <>
        {leading ? <BookBar>{leading}</BookBar> : null}
        <ReaderStatusView
          kind="loading"
          message={ebookText(t, "ebook.layoutLoading")}
          testID="ebook-layout-loading"
        />
      </>
    );
  if (state.status === "failed")
    return (
      <>
        {leading ? <BookBar>{leading}</BookBar> : null}
        <View style={styles.failed}>
          <ReaderStatusView
            kind="failed"
            code={state.code}
            message={`${ebookText(t, "ebook.layoutFailed")} ${state.message}`}
            onRetry={onRetry}
            testID="ebook-layout-failed"
          />
          <Button variant="secondary" size="sm" onPress={onUseReading}>
            {ebookText(t, "ebook.showReading")}
          </Button>
        </View>
      </>
    );
  return (
    <LayoutFrame
      document={state.document}
      width={width}
      title={ebookText(t, "ebook.layoutTitle")}
      enabled={enabled}
      sourceId={sourceId}
      positions={positions}
      isCurrent={isCurrent}
      leading={leading}
      testID="ebook-layout"
    />
  );
});

const styles = StyleSheet.create((theme) => ({
  failed: { flex: 1, alignItems: "center", gap: theme.spacing[3], padding: theme.spacing[4] },
}));
