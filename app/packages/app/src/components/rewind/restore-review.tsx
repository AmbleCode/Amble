import { useCallback } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { AgentRewindPreview } from "@getpaseo/protocol/messages";
import {
  checkpointCoverage,
  buildRestoreDiff,
  CheckpointCoverageStatus,
  type CheckpointRestoreMode,
} from "@/features/agent-session/checkpoint-coverage";
import { Button } from "@/components/ui/button";
import { DiffViewer } from "@/components/diff-viewer";
import { plainRewindError } from "./plain-rewind-error";
import { ProviderRestore } from "./provider-restore";

interface Props {
  mode: CheckpointRestoreMode;
  preview?: AgentRewindPreview;
  error?: string;
  busy: boolean;
  compact: boolean;
  onRestore: () => void;
  onBack: () => void;
  /** Set only when the review was refused and this computer can run the provider's own rewind. */
  onProviderRestore?: () => void;
  onAlternative?: (target: "tab" | "workspace") => void;
}
function previewMessage(
  preview: AgentRewindPreview | undefined,
  error: string | undefined,
): string {
  if (error) return plainRewindError(error);
  if (!preview) return "Checking protected checkpoint coverage...";
  return `Host-owned checkpoint: ${preview.files.length} files. Native preview reports ${preview.insertions ?? "unknown"} insertions / ${preview.deletions ?? "unknown"} deletions. Target bytes below come from Amble's observed checkpoints, not the SDK.`;
}
export function RestoreReview({
  mode,
  preview,
  error,
  busy,
  compact,
  onRestore,
  onBack,
  onProviderRestore,
  onAlternative,
}: Props) {
  const { t } = useTranslation();
  const coverage = checkpointCoverage(mode);
  const worktree = useCallback(() => onAlternative?.("workspace"), [onAlternative]);
  const conversation = useCallback(() => onAlternative?.("tab"), [onAlternative]);
  return (
    <View style={styles.review} testID="rewind-coverage-review">
      <Text style={styles.title}>
        {t("rewind.coverage.title", { defaultValue: "Review restoration" })}
      </Text>
      <Text style={styles.text}>{coverage.effect}</Text>
      <Text style={styles.text}>{coverage.limit}</Text>
      <CheckpointCoverageStatus />
      {coverage.files ? (
        <View testID="rewind-file-preview">
          <Text style={styles.text}>{previewMessage(preview, error)}</Text>
          {preview?.files.map((file) => (
            <View key={file.path}>
              <Text style={styles.text}>{file.path}</Text>
              <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled>
                <DiffViewer diffLines={buildRestoreDiff(file.current, file.target)} />
              </ScrollView>
            </View>
          ))}
          <Text style={styles.text}>
            Keep your work: conversation-only Undo leaves files intact. A new worktree starts from a
            Git revision; current uncommitted and untracked files stay in the original workspace.
          </Text>
        </View>
      ) : null}
      {onProviderRestore ? (
        <ProviderRestore busy={busy} compact={compact} onConfirm={onProviderRestore} />
      ) : null}
      {onAlternative ? (
        <>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onPress={worktree}
            testID="rewind-alternative-worktree"
          >
            Try another approach in a new workspace
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onPress={conversation}
            testID="rewind-alternative-conversation"
          >
            Prepare another conversation (shared files)
          </Button>
        </>
      ) : null}
      <Button
        size={compact ? "md" : "sm"}
        variant="outline"
        disabled={busy || (coverage.files && (!preview || Boolean(error)))}
        onPress={onRestore}
        testID="rewind-confirm"
      >
        {t("rewind.coverage.confirm", { defaultValue: "Restore this point" })}
      </Button>
      <Button
        size={compact ? "md" : "sm"}
        variant="ghost"
        disabled={busy}
        onPress={onBack}
        testID="rewind-back"
      >
        {t("common.back", { defaultValue: "Back" })}
      </Button>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  review: { padding: theme.spacing[3], gap: theme.spacing[2], maxWidth: 300 },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
