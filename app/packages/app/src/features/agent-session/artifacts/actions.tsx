import { useCallback } from "react";
import type { Artifact } from "@getpaseo/protocol/artifacts";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

export type ArtifactActionName = "archive" | "restore" | "delete";

export interface ArtifactActionsProps {
  artifact: Artifact;
  /** The request in flight, if any. Every button is disabled while one runs. */
  busy: ArtifactActionName | null;
  confirmingDelete: boolean;
  /** Host message from the last failed mutation. */
  error: string | null;
  onArchive(): void;
  onRestore(): void;
  onRequestDelete(): void;
  onConfirmDelete(): void;
  onCancelDelete(): void;
}

export function ArtifactActions({
  artifact,
  busy,
  confirmingDelete,
  error,
  onArchive,
  onRestore,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}: ArtifactActionsProps) {
  const { t } = useTranslation();
  const disabled = busy !== null;
  const archived = artifact.archivedAt !== null;
  const handleArchive = useCallback(() => onArchive(), [onArchive]);
  const handleRestore = useCallback(() => onRestore(), [onRestore]);
  const handleRequestDelete = useCallback(() => onRequestDelete(), [onRequestDelete]);
  const handleConfirmDelete = useCallback(() => onConfirmDelete(), [onConfirmDelete]);
  const handleCancelDelete = useCallback(() => onCancelDelete(), [onCancelDelete]);

  return (
    <View style={styles.container}>
      {archived ? <Text style={styles.status}>{t("artifactsLibrary.archived")}</Text> : null}
      {confirmingDelete ? (
        <View style={styles.confirm}>
          <Text accessibilityLiveRegion="polite" style={styles.message}>
            {t("artifactsLibrary.deleteConfirm")}
          </Text>
          <View style={styles.row}>
            <Button
              variant="destructive"
              size="sm"
              loading={busy === "delete"}
              disabled={disabled}
              onPress={handleConfirmDelete}
            >
              {t("artifactsLibrary.delete")}
            </Button>
            <Button variant="ghost" size="sm" disabled={disabled} onPress={handleCancelDelete}>
              {t("artifactsLibrary.cancel")}
            </Button>
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          {archived ? (
            <Button
              variant="outline"
              size="sm"
              loading={busy === "restore"}
              disabled={disabled}
              onPress={handleRestore}
            >
              {t("artifactsLibrary.restore")}
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              loading={busy === "archive"}
              disabled={disabled}
              onPress={handleArchive}
            >
              {t("artifactsLibrary.archive")}
            </Button>
          )}
          <Button variant="ghost" size="sm" disabled={disabled} onPress={handleRequestDelete}>
            {t("artifactsLibrary.delete")}
          </Button>
        </View>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flexShrink: 0,
    maxWidth: "100%",
    gap: theme.spacing[2],
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  confirm: { gap: theme.spacing[2] },
  status: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  message: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
}));
