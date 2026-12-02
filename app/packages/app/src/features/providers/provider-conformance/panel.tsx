import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useStableEvent } from "@/hooks/use-stable-event";
import {
  evidenceStyles as styles,
  type EvidenceViewScope,
  type EvidenceViewFreshness,
} from "@/features/verification/run-evidence";

export type ProviderCapabilityId =
  | "instructions"
  | "instruction-consumption"
  | "tools"
  | "permissions"
  | "review"
  | "goals"
  | "context-usage"
  | "compaction";
export interface ProviderRuntimeViewIdentity {
  provider: string;
  runtimeId: string;
  version: string | null;
  sessionId: string;
  configurationRevision: string;
}
export interface ProviderConformanceViewReport {
  scope: EvidenceViewScope;
  runtime: ProviderRuntimeViewIdentity | null;
  observedAt: string;
  capabilities: Array<{
    capability: ProviderCapabilityId;
    configured: string;
    delivered: string;
    observed: string;
    freshness: EvidenceViewFreshness;
    diagnosticAvailable: boolean;
    blocker: string | null;
    evidence: Array<{
      referenceId: string;
      stage: string;
      origin: string;
      observedAt: string | null;
    }>;
  }>;
  diagnostic: string | null;
}
const names: Record<ProviderCapabilityId, string> = {
  instructions: "Instructions",
  "instruction-consumption": "Native instruction consumption",
  tools: "Tools",
  permissions: "Permission decisions",
  review: "Native review",
  goals: "Native goals",
  "context-usage": "Context usage",
  compaction: "Compaction retention",
};
function evidenceRows(evidence: ProviderConformanceViewReport["capabilities"][number]["evidence"]) {
  const occurrences = new Map<string, number>();
  return evidence.map((item) => {
    const identity = JSON.stringify([item.referenceId, item.stage, item.origin, item.observedAt]);
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return { item, key: `${identity}:${occurrence}` };
  });
}
export function ProviderConformancePanel({
  report,
  pending = false,
  error,
  supported = true,
  visible = true,
  onRefresh,
  onDiagnose,
}: {
  report: ProviderConformanceViewReport | null;
  pending?: boolean;
  error?: string | null;
  supported?: boolean;
  visible?: boolean;
  onRefresh?(): void;
  onDiagnose?(capability: ProviderCapabilityId, expected: ProviderRuntimeViewIdentity): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  if (!visible) return null;
  return (
    <View style={styles.section} testID="provider-conformance-panel">
      <View style={styles.actions}>
        <Text style={styles.heading} accessibilityRole="header">
          Provider capabilities
        </Text>
        {supported && onRefresh ? (
          <Button variant="outline" size={size} disabled={pending} onPress={onRefresh}>
            Refresh provider evidence
          </Button>
        ) : null}
      </View>
      {!supported ? (
        <Text style={styles.detail}>
          Update this computer to inspect provider capability evidence.
        </Text>
      ) : null}
      {pending ? (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          Checking provider evidence…
        </Text>
      ) : null}
      {error ? (
        <Text style={styles.detail} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {supported && !pending && !report && !error ? (
        <Text style={styles.detail}>Provider capability evidence is unavailable.</Text>
      ) : null}
      {supported && report ? (
        <>
          <Text style={styles.detail}>
            Computer {report.scope.computerId} · Agent {report.scope.agentId} · Run{" "}
            {report.scope.runId}
          </Text>
          <Text style={styles.body}>
            {report.runtime
              ? `${report.runtime.provider} · ${report.runtime.runtimeId} · ${report.runtime.version ?? "version unknown"}`
              : "An active supported conversation is required."}
          </Text>
          {report.capabilities.map((capability) => (
            <CapabilityRow
              key={capability.capability}
              capability={capability}
              runtime={report.runtime}
              pending={pending}
              onDiagnose={onDiagnose}
            />
          ))}
          {report.diagnostic ? <Text style={styles.detail}>{report.diagnostic}</Text> : null}
          <Text style={styles.detail}>Observed {report.observedAt}</Text>
        </>
      ) : null}
    </View>
  );
}

function CapabilityRow({
  capability,
  runtime,
  pending,
  onDiagnose,
}: {
  capability: ProviderConformanceViewReport["capabilities"][number];
  runtime: ProviderRuntimeViewIdentity | null;
  pending: boolean;
  onDiagnose?(capability: ProviderCapabilityId, expected: ProviderRuntimeViewIdentity): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const diagnose = useStableEvent(() => {
    if (runtime) onDiagnose?.(capability.capability, runtime);
  });
  return (
    <View style={styles.row}>
      <Text style={styles.body}>
        {names[capability.capability]} · {capability.freshness}
      </Text>
      <Text style={styles.detail}>
        Configured: {capability.configured} · Delivered: {capability.delivered} · Observed:{" "}
        {capability.observed}
      </Text>
      {evidenceRows(capability.evidence).map(({ item, key }) => (
        <Text key={key} style={styles.detail}>
          {item.referenceId} · {item.stage} · {item.origin} ·{" "}
          {item.observedAt ?? "observation time unavailable"}
        </Text>
      ))}
      {capability.blocker ? <Text style={styles.detail}>{capability.blocker}</Text> : null}
      {runtime && capability.diagnosticAvailable && onDiagnose ? (
        <Button
          variant="outline"
          size={size}
          disabled={pending}
          accessibilityLabel={`Check installed ${names[capability.capability]}`}
          onPress={diagnose}
        >
          Check installed capability
        </Button>
      ) : null}
    </View>
  );
}
