import { Text, View } from "react-native";
import {
  evidenceStyles as styles,
  type EvidenceViewScope,
} from "@/features/verification/run-evidence";
export interface ProgressObserverViewSnapshot {
  scope: EvidenceViewScope;
  coverage: "observed" | "unknown";
  waiting: "permission" | "long-running-tool" | "intentional-polling" | null;
  ended: boolean;
  advisories: Array<{
    id: string;
    operation: string;
    reason: "repeated-failure" | "repeated-read-without-evidence";
    failureCode: string | null;
    attempts: number;
    state: "active" | "resolved" | "stale";
    recovery: string;
  }>;
}
const waits = {
  permission: "Waiting for permission",
  "long-running-tool": "A tool is still running",
  "intentional-polling": "Waiting for an expected update",
};
export function ProgressObserverPanel({
  snapshot,
  visible = true,
}: {
  snapshot: ProgressObserverViewSnapshot | null;
  visible?: boolean;
}) {
  if (!visible) return null;
  return (
    <View style={styles.section} testID="progress-observer-panel">
      <Text style={styles.heading} accessibilityRole="header">
        Progress observations
      </Text>
      {!snapshot || snapshot.coverage === "unknown" ? (
        <Text style={styles.detail}>Progress evidence is unavailable.</Text>
      ) : null}
      {snapshot?.waiting ? (
        <Text style={styles.body}>
          {waits[snapshot.waiting]} on {snapshot.scope.computerId}.
        </Text>
      ) : null}
      {snapshot?.ended ? (
        <Text style={styles.detail}>
          The observed task has settled. Its outcome remains with the task owner.
        </Text>
      ) : null}
      {snapshot?.advisories.map((advisory) => (
        <View
          key={advisory.id}
          style={styles.row}
          accessibilityLiveRegion={advisory.state === "active" ? "polite" : "none"}
        >
          <Text style={styles.body}>
            {advisory.operation} · {advisory.state}
          </Text>
          <Text style={styles.detail}>
            {advisory.attempts} matching{" "}
            {advisory.reason === "repeated-failure" ? "failures" : "reads without new evidence"}
            {advisory.failureCode ? ` · ${advisory.failureCode}` : ""}
          </Text>
          {advisory.state === "active" ? (
            <Text style={styles.detail}>{advisory.recovery}</Text>
          ) : null}
        </View>
      ))}
      {snapshot?.coverage === "observed" &&
      !snapshot.waiting &&
      !snapshot.ended &&
      !snapshot.advisories.length ? (
        <Text style={styles.detail}>No repeated-failure advisory in the observed history.</Text>
      ) : null}
    </View>
  );
}
