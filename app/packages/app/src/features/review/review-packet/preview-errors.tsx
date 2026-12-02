import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  previewErrorDraft,
  type ReviewPreviewErrors as PreviewErrorSnapshot,
  type ReviewPreviewSource,
} from "./preview-errors-model";
import { styles } from "./styles";

export { previewErrorDraft } from "./preview-errors-model";
export function ReviewPreviewErrors({
  evidence,
  onRepair,
  disabled,
  visible,
  showHeading = true,
}: {
  evidence: PreviewErrorSnapshot | null;
  onRepair?: (text: string) => Promise<void>;
  disabled: boolean;
  visible: boolean;
  showHeading?: boolean;
}) {
  const compact = useIsCompactFormFactor();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const pendingAction = useRef(false);
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
    pendingAction.current = false;
  }, []);
  useEffect(() => {
    invalidate();
    setPending(false);
    setFeedback("");
    return invalidate;
  }, [visible, evidence, onRepair, invalidate]);
  const observationCount =
    evidence?.sources.reduce((total, source) => total + source.observations.length, 0) ?? 0;
  const add = useCallback(async () => {
    if (
      !onRepair ||
      !evidence ||
      !visible ||
      pendingAction.current ||
      disabled ||
      !observationCount
    )
      return;
    pendingAction.current = true;
    const current = generation.current;
    setPending(true);
    setFeedback("");
    try {
      await onRepair(previewErrorDraft(evidence));
      if (current === generation.current) setFeedback("Added to your unsent draft.");
    } catch {
      if (current === generation.current)
        setFeedback("PREVIEW_ERROR_DRAFT_UNAVAILABLE: Your draft could not be updated.");
    } finally {
      if (current === generation.current) {
        pendingAction.current = false;
        setPending(false);
      }
    }
  }, [onRepair, disabled, evidence, visible, observationCount]);
  const pressAdd = useCallback(() => {
    void add();
  }, [add]);
  return (
    <View style={styles.section} testID="review-preview-errors">
      {showHeading ? <Text style={styles.heading}>Local preview errors</Text> : null}
      <Text style={styles.body}>
        Observations only, not a health check. Capture again to refresh.
      </Text>
      {evidence ? (
        <PreviewSources evidence={evidence} />
      ) : (
        <Text style={styles.body}>
          Capture a review to include evidence from the existing local preview collector.
        </Text>
      )}
      {onRepair && observationCount ? (
        <Button
          size={compact ? "md" : "sm"}
          variant="outline"
          disabled={disabled || pending || !visible}
          onPress={pressAdd}
          testID="review-preview-errors-draft"
        >
          {pending ? "Adding..." : "Add recorded preview errors to draft"}
        </Button>
      ) : null}
      {feedback ? (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {feedback}
        </Text>
      ) : null}
    </View>
  );
}
function PreviewSources({ evidence }: { evidence: PreviewErrorSnapshot }) {
  return (
    <View style={styles.section}>
      <Text style={styles.body}>Captured: {new Date(evidence.capturedAt).toLocaleString()}</Text>
      {!evidence.sources.length ? (
        <Text style={styles.body}>
          Capture unavailable for this workspace. A supported local Electron project preview is
          required; native, remote and non-Electron surfaces are unavailable.
        </Text>
      ) : null}
      {evidence.sources.map((source) => (
        <PreviewSource key={source.label} source={source} />
      ))}
      <Text style={styles.body}>
        Omitted previews: {evidence.omittedSources} - omitted observations:{" "}
        {evidence.omittedObservations} - collector-dropped observations: {evidence.dropped}
      </Text>
    </View>
  );
}
function PreviewSource({ source }: { source: ReviewPreviewSource }) {
  const status = {
    available: "Collecting at capture",
    paused: "Paused at capture; observations are historical",
    unavailable: "Unavailable at capture; observations are historical",
  }[source.availability];
  return (
    <View style={styles.section}>
      <Text style={styles.body}>
        {source.label} - {status}
      </Text>
      {source.reason ? <Text style={styles.body}>{source.reason}</Text> : null}
      <Text selectable style={styles.body}>
        {source.observations.length
          ? source.observations
              .map(
                (item) =>
                  `${item.observedAt} - ${item.message}${item.line !== null ? ` - line ${item.line}` : ""}`,
              )
              .join("\n")
          : "No eligible console errors were observed. This is not a health check."}
      </Text>
      {source.omittedObservations ? (
        <Text style={styles.body}>
          Omitted observations for this preview: {source.omittedObservations}
        </Text>
      ) : null}
    </View>
  );
}
