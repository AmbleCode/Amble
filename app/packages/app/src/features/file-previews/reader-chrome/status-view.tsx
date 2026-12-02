import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { isNative } from "@/constants/platform";
import type { Theme } from "@/styles/theme";
import { useReaderChrome } from "./context";
import { copyOutcomeKey } from "./copy";
import { ReaderLiveRegion } from "./live-region";
import { readerText, type ReaderChromeStringKey } from "./strings";
import { useCopyAction } from "./use-copy-action";
import { statusPresentation, type ReaderStatusKind } from "./status";

const ThemedSpinner = withUnistyles(LoadingSpinner);
const spinnerMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const buttonSize = isNative ? "md" : "sm";

/** The typed diagnostic code, behind a Details disclosure with a truthful Copy details. */
function StatusDetails({ code }: { code: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const state = useMemo(() => ({ expanded: open }), [open]);
  const { copy, outcome } = useCopyAction(undefined, code);
  const copyCode = useCallback(() => void copy(code), [code, copy]);
  const copyLabel = outcome
    ? readerText(t, copyOutcomeKey(outcome) as ReaderChromeStringKey)
    : readerText(t, "readerChrome.status.copyDetails");
  return (
    <View style={styles.details}>
      <Button variant="ghost" size={buttonSize} onPress={toggle} accessibilityState={state}>
        {readerText(t, "readerChrome.status.details")}
      </Button>
      {open ? (
        <View style={styles.codeRow}>
          <Text selectable style={styles.code}>
            {code}
          </Text>
          <Button variant="ghost" size={buttonSize} onPress={copyCode}>
            {copyLabel}
          </Button>
          <ReaderLiveRegion message={outcome ? copyLabel : ""} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One state surface for loading / empty / unavailable / disconnected / denied / failed.
 * It keeps a stable minimum height so a state change does not move the layout. Typed codes
 * are never shown raw: they sit under Details with Copy details. Download original appears
 * only when the host supplied a download action and the state can be resolved by it.
 */
export function ReaderStatusView({
  kind,
  message,
  code,
  allowDownload = true,
  onRetry,
  retrying = false,
  testID,
}: {
  kind: ReaderStatusKind;
  /** Owner's sentence; falls back to the generic title for the state. */
  message?: string;
  /** Typed diagnostic code, such as OFFICE_INVALID. */
  code?: string;
  /** False when the host refused the file: offering its original would only be refused again. */
  allowDownload?: boolean;
  /** Offers Retry for a failure the person can re-attempt. */
  onRetry?: () => void;
  retrying?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const chrome = useReaderChrome();
  const presentation = statusPresentation(kind);
  const text = message ?? readerText(t, presentation.titleKey);
  const retry = onRetry ? (
    <Button variant="outline" size={buttonSize} onPress={onRetry} loading={retrying}>
      {readerText(t, "readerChrome.status.retry")}
    </Button>
  ) : null;

  if (!presentation.alert)
    return (
      <View style={styles.center} testID={testID ?? "reader-status"}>
        {presentation.busy ? <ThemedSpinner size="small" uniProps={spinnerMapping} /> : null}
        <Text style={styles.muted}>{text}</Text>
        {retry}
      </View>
    );

  const canDownload =
    allowDownload &&
    presentation.offersDownload &&
    Boolean(chrome?.onDownload) &&
    !chrome?.downloadDisabled;
  return (
    <View style={styles.center} testID={testID ?? "reader-status"}>
      <View style={styles.alert}>
        <Alert size="sm" variant={presentation.alertVariant ?? "info"} description={text}>
          {canDownload ? (
            <Button variant="outline" size={buttonSize} onPress={chrome?.onDownload}>
              {readerText(t, "readerChrome.status.download")}
            </Button>
          ) : null}
          {retry}
        </Alert>
        {code ? <StatusDetails code={code} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  center: {
    flex: 1,
    minHeight: 160,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  alert: { width: "100%", maxWidth: 520, gap: theme.spacing[2] },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  details: { gap: theme.spacing[1] },
  codeRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], flexWrap: "wrap" },
  code: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
}));
