import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { useCopyAction } from "@/features/file-previews/reader-chrome";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useStableEvent } from "@/hooks/use-stable-event";
import type { RunEvidenceViewRecord } from "./view";
import { evidenceStyles as styles } from "./styles";

function blockerRows(blockers: RunEvidenceViewRecord["blockers"]) {
  const occurrences = new Map<string, number>();
  return blockers.map((blocker) => {
    const identity = JSON.stringify([blocker.code, blocker.message]);
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return { blocker, key: `${identity}:${occurrence}` };
  });
}

/** Read-only composition. Existing result/check openers and refresh own their work. */
export function RunEvidencePanel({
  record,
  pending = false,
  error,
  supported = true,
  visible = true,
  onRefresh,
  onOpenCheck,
  onOpenReview,
}: {
  record: RunEvidenceViewRecord | null;
  pending?: boolean;
  error?: string | null;
  supported?: boolean;
  visible?: boolean;
  onRefresh?(): void;
  onOpenCheck?(receiptId: string): void;
  onOpenReview?(receiptId: string): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  if (!visible) return null;
  return (
    <View style={styles.section} testID="run-evidence-panel">
      <View style={styles.actions}>
        <Text style={styles.heading} accessibilityRole="header">
          Run evidence
        </Text>
        {supported && onRefresh ? (
          <Button variant="outline" size={size} onPress={onRefresh} disabled={pending}>
            Refresh run evidence
          </Button>
        ) : null}
      </View>
      {!supported ? (
        <Text style={styles.detail}>Update this computer to inspect run evidence.</Text>
      ) : null}
      {pending ? (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          Loading run evidence…
        </Text>
      ) : null}
      {error ? (
        <Text style={styles.detail} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {supported && !pending && !record && !error ? (
        <Text style={styles.detail}>No run evidence is available.</Text>
      ) : null}
      {supported && record ? (
        <RunDetails record={record} onOpenCheck={onOpenCheck} onOpenReview={onOpenReview} />
      ) : null}
    </View>
  );
}

function RunDetails({
  record,
  onOpenCheck,
  onOpenReview,
}: {
  record: RunEvidenceViewRecord;
  onOpenCheck?(receiptId: string): void;
  onOpenReview?(receiptId: string): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const runId = record.scope.runId;
  const { copy, outcome, pending: copying } = useCopyAction(undefined, runId);
  const copyRunId = useStableEvent(() => {
    void copy(runId);
  });
  return (
    <>
      <Text style={styles.detail}>
        Computer {record.scope.computerId} · Project {record.scope.projectId} · Workspace{" "}
        {record.scope.workspaceId}
      </Text>
      <Text style={styles.detail}>Agent {record.scope.agentId}</Text>
      <View style={styles.actions}>
        <Text
          selectable
          style={[styles.detail, styles.identifier]}
          accessibilityLabel={`Run ID ${runId}`}
        >
          Run ID {runId}
        </Text>
        <Button variant="ghost" size={size} disabled={copying} onPress={copyRunId}>
          Copy run ID
        </Button>
      </View>
      {outcome ? (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          {outcome.status === "copied" ? "Run ID copied." : "Unable to copy run ID."}
        </Text>
      ) : null}
      {record.run ? (
        <View style={styles.row}>
          <Text style={styles.body}>{record.run.request}</Text>
          <Text style={styles.detail}>
            Request {record.run.requestId} · Task {record.run.settlement} · Evidence{" "}
            {record.run.freshness}
          </Text>
          <Text style={styles.detail}>
            Producer {record.run.producer.agentId} · {record.run.producer.provider} ·{" "}
            {record.run.producer.model ?? "model unknown"}
          </Text>
          <Text style={styles.detail}>
            Goal {record.run.goal.status ?? "unknown"} · {record.run.goal.authority} authority
          </Text>
          <Text style={styles.detail}>
            Context plan {record.run.contextPlanId ?? "unavailable"}
          </Text>
        </View>
      ) : (
        <Text style={styles.detail}>Run state {record.coverage.run}</Text>
      )}
      <Text style={styles.detail}>
        Source {record.currentSource.revision ?? "unknown"} · Policy{" "}
        {record.currentSource.policyRevision ?? "unknown"}
      </Text>
      <Text style={styles.body}>Checks · {record.coverage.checks}</Text>
      {record.checks.map((check) => (
        <CheckRow key={check.receiptId} check={check} onOpen={onOpenCheck} />
      ))}
      <Text style={styles.body}>Review · {record.coverage.review}</Text>
      {record.reviews.map((review) => (
        <ReviewRow key={review.receiptId} review={review} onOpen={onOpenReview} />
      ))}
      <View style={styles.row}>
        <Text style={styles.body}>Usage · {record.coverage.usage}</Text>
        <Text style={styles.detail}>
          Reported cost{" "}
          {record.usage?.reportedCostUsd == null
            ? "unknown"
            : `$${record.usage.reportedCostUsd.toFixed(4)}`}
        </Text>
        <Text style={styles.detail}>
          Input tokens {record.usage?.inputTokens ?? "unknown"} · Output tokens{" "}
          {record.usage?.outputTokens ?? "unknown"}
        </Text>
        {record.usage?.missingCoverage ? (
          <Text style={styles.detail}>Reported usage has missing coverage.</Text>
        ) : null}
      </View>
      {record.blockers.length ? (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <Text style={styles.body}>Current blockers</Text>
          {blockerRows(record.blockers).map(({ blocker, key }) => (
            <Text key={key} style={styles.detail}>
              {blocker.message} ({blocker.code})
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={styles.detail}>Observed {record.observedAt}</Text>
    </>
  );
}

function CheckRow({
  check,
  onOpen,
}: {
  check: RunEvidenceViewRecord["checks"][number];
  onOpen?(receiptId: string): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const open = useStableEvent(() => onOpen?.(check.receiptId));
  return (
    <View style={styles.row}>
      <Text style={styles.body}>
        {check.label} · {check.status} · {check.freshness}
      </Text>
      {(check.kind === "test" || check.kind === "browser") && !check.structured ? (
        <Text style={styles.detail}>Process result; assertion coverage unavailable.</Text>
      ) : null}
      {onOpen ? (
        <Button
          size={size}
          variant="ghost"
          accessibilityLabel={`Open check ${check.label}`}
          onPress={open}
        >
          Open check evidence
        </Button>
      ) : null}
    </View>
  );
}

function ReviewRow({
  review,
  onOpen,
}: {
  review: RunEvidenceViewRecord["reviews"][number];
  onOpen?(receiptId: string): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const open = useStableEvent(() => onOpen?.(review.receiptId));
  return (
    <View style={styles.row}>
      <Text style={styles.body}>
        {review.outcome} · {review.independence} · {review.freshness}
      </Text>
      <Text style={styles.detail}>
        Reviewer {review.reviewer.agentId} · {review.reviewer.provider}
      </Text>
      {onOpen ? (
        <Button
          size={size}
          variant="ghost"
          accessibilityLabel={`Open review by ${review.reviewer.agentId}`}
          onPress={open}
        >
          Open review evidence
        </Button>
      ) : null}
    </View>
  );
}
