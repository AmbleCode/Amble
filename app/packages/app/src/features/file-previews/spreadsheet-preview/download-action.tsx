import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import Download from "lucide-react-native/icons/download";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { isNative } from "@/constants/platform";
import { saveSpreadsheet, spreadsheetDownloadName } from "./save";

export function SpreadsheetDownloadAction({
  bytes,
  filename,
}: {
  bytes: Uint8Array;
  filename: string;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const generation = useRef(0);
  const saving = useRef(false);
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [bytes, filename],
  );
  const download = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    const request = ++generation.current;
    const active = () => request === generation.current;
    setPending(true);
    setMessage(null);
    try {
      const result = await saveSpreadsheet(bytes, filename, active);
      if (active() && result)
        setMessage(result === "browser" ? "downloads.browserStarted" : "spreadsheet.shareOpened");
    } catch (error) {
      if (active())
        setMessage(
          error instanceof Error && error.message === "SPREADSHEET_SAVE_UNAVAILABLE"
            ? "downloads.saveUnavailable"
            : "spreadsheet.saveFailed",
        );
    } finally {
      saving.current = false;
      if (active()) setPending(false);
    }
  }, [bytes, filename]);
  return (
    <View style={styles.action}>
      <Button
        variant="ghost"
        size={isNative ? "md" : "sm"}
        leftIcon={Download}
        onPress={download}
        loading={pending}
        accessibilityLabel={t("spreadsheet.downloadFile", {
          filename: spreadsheetDownloadName(filename),
        })}
        testID="spreadsheet-download"
      >
        {t("spreadsheet.download")}
      </Button>
      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {t(message)}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  action: { alignItems: "flex-end", gap: theme.spacing[1], maxWidth: "100%" },
  message: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
