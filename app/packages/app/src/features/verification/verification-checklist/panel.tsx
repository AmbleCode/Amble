import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Button } from "@/components/ui/button";
import type {
  ReviewPreview,
  ReviewCheckReceipt,
  ReviewCheckKind,
} from "@getpaseo/protocol/project-review";
const kinds: readonly ReviewCheckKind[] = ["lint", "type", "build", "test", "browser"];
interface ChecklistProps {
  preview: ReviewPreview;
  receipts: readonly ReviewCheckReceipt[];
  disabled: boolean;
  onStart(kind: ReviewCheckKind): void;
  onRefresh(runId: string): void;
}
function useCopy() {
  const { t } = useTranslation();
  return (key: string, defaultValue: string) => t(`reviewPresets.${key}`, { defaultValue });
}
export function VerificationChecklist({
  preview,
  receipts,
  disabled,
  onStart,
  onRefresh,
}: ChecklistProps) {
  const copy = useCopy();
  return (
    <View style={styles.section} testID="verification-checklist">
      <Text style={styles.heading}>{copy("checklist", "Verification checklist")}</Text>
      <Text style={styles.body}>
        {copy(
          "processLimits",
          "Checks use current checkout workspace scripts and their existing permissions. A base policy does not approve the executable script contents. Test/browser process exits do not establish test counts or a passing suite; structured Tests evidence remains separate.",
        )}
      </Text>
      {kinds.map((kind) => (
        <ChecklistRow
          key={kind}
          kind={kind}
          preview={preview}
          check={preview.checks.find((entry) => entry.kind === kind)}
          receipt={receipts.find(
            (entry) => entry.kind === kind && entry.presetId === preview.presetId,
          )}
          disabled={disabled}
          onStart={onStart}
          onRefresh={onRefresh}
        />
      ))}
    </View>
  );
}
interface RowProps extends Pick<ChecklistProps, "preview" | "disabled" | "onStart" | "onRefresh"> {
  kind: ReviewCheckKind;
  check?: ReviewPreview["checks"][number];
  receipt?: ReviewCheckReceipt;
}
function evidenceFreshness(receipt: ReviewCheckReceipt, preview: ReviewPreview) {
  const matches =
    receipt.presetVersion === preview.presetVersion &&
    receipt.policy.revision === preview.policy.revision &&
    receipt.policy.commit === preview.policy.commit;
  return matches ? receipt.freshness : "stale";
}
const statusCopy = {
  completed: "Process completed; test outcome unavailable",
  passed: "Command passed",
  running: "Running",
  failed: "Command failed",
  unknown: "Outcome unknown",
};
const freshnessCopy = {
  current: "Matched at last check",
  stale: "Source or policy changed",
  unknown: "Source freshness unknown",
};
function ChecklistRow({ kind, preview, check, receipt, disabled, onStart, onRefresh }: RowProps) {
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const run = useCallback(() => onStart(kind), [onStart, kind]);
  const refresh = useCallback(() => {
    if (receipt) onRefresh(receipt.runId);
  }, [onRefresh, receipt]);
  const title = kind === "type" ? "Types" : kind.charAt(0).toUpperCase() + kind.slice(1);
  return (
    <View style={styles.row} testID={`verification-${kind}`}>
      <View style={styles.text}>
        <Text style={styles.heading}>{copy(`kinds.${kind}`, title)}</Text>
        <Text style={styles.body}>
          {check
            ? `${check.scriptName} | ${copy(`availability.${check.availability}`, check.availability)}`
            : copy("missingSetup", "No check configured")}
        </Text>
        {receipt ? (
          <ReceiptLabel receipt={receipt} preview={preview} />
        ) : (
          <Text style={styles.body}>{copy("notRun", "Not run")}</Text>
        )}
      </View>
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          disabled={
            disabled || !check || check.availability !== "ready" || receipt?.status === "running"
          }
          onPress={run}
        >
          {copy("run", "Run check")}
        </Button>
        {receipt ? (
          <Button size={size} variant="outline" disabled={disabled} onPress={refresh}>
            {copy("checkEvidence", "Check evidence")}
          </Button>
        ) : null}
      </View>
    </View>
  );
}
function ReceiptLabel({
  receipt,
  preview,
}: {
  receipt: ReviewCheckReceipt;
  preview: ReviewPreview;
}) {
  const copy = useCopy();
  const freshness = evidenceFreshness(receipt, preview);
  return (
    <>
      <Text style={styles.body}>
        {copy(`status.${receipt.status}`, statusCopy[receipt.status])} |{" "}
        {copy(`freshness.${freshness}`, freshnessCopy[freshness])}
      </Text>
      <Text style={styles.meta}>
        {new Date(receipt.startedAt).toLocaleString()} | {copy("exit", "Exit")}{" "}
        {receipt.exitCode ?? "unknown"} |{" "}
        {receipt.before?.content.slice(0, 12) ?? copy("unknown", "Source unknown")}
      </Text>
    </>
  );
}
const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  body: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: {
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  text: { gap: theme.spacing[1], flexShrink: 1 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
