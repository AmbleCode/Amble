import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useFilePicker } from "@/hooks/use-file-picker";
import type { ControlSize as FieldControlSize } from "@/components/ui/control-geometry";
import type { ConversationHandoffModel, HandoffState } from "./model";

export function ConversationExportInput({
  model,
  state,
  size,
}: {
  model: ConversationHandoffModel;
  state: HandoffState;
  size: FieldControlSize;
}) {
  const { t } = useTranslation();
  const { pickFiles } = useFilePicker();
  const open = useCallback(() => model.importFile(pickFiles), [model, pickFiles]);
  const result = state.fileResult;
  return (
    <View style={styles.container}>
      <Button
        variant="ghost"
        size={size}
        disabled={state.pending || state.filePending}
        loading={state.filePending}
        onPress={open}
        testID="conversation-handoff-open-file"
      >
        {t("importSession.handoff.openExport")}
      </Button>
      {result?.status === "invalid" ? (
        <Text
          accessibilityRole="alert"
          style={styles.error}
          testID="conversation-handoff-file-error"
        >
          {t(`importSession.handoff.errors.${result.code}`)}
        </Text>
      ) : null}
      {result?.status === "ready" ? (
        <Text style={styles.hint} testID="conversation-handoff-file-summary">
          {t("importSession.handoff.exportLoaded", {
            name: state.fileName,
            count: result.parsed.conversations.length,
          })}
          {result.ignoredFiles > 0
            ? ` ${t("importSession.handoff.ignoredFiles", { count: result.ignoredFiles })}`
            : ""}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2] },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  error: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
