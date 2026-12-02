import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import type { SongKnowledgeSnapshot } from "@getpaseo/protocol/song-knowledge";
import { Button } from "@/components/ui/button";
import { learningStatusView } from "./learning-status";
import { styles } from "./styles";
import { useBotsKnowledgeText } from "./strings";

export type StartLearningResult = "started" | "policy-off";

/**
 * Status header of the Learning tab. When this conversation can never enroll it offers the one thing
 * that works: a new, empty conversation with learning on. Enrollment itself is never changed here.
 */
export function LearningStatusCard({
  snapshot,
  error,
  start,
  notify,
}: {
  snapshot: SongKnowledgeSnapshot | null;
  error: string | null;
  /** Prepares an empty conversation for this Bot. Never sends anything. */
  start?: () => Promise<StartLearningResult>;
  notify(message: string): void;
}) {
  const k = useBotsKnowledgeText();
  const view = learningStatusView(snapshot, error);
  const [starting, setStarting] = useState(false);
  const onStart = useCallback(() => {
    if (!start) return;
    setStarting(true);
    void start()
      .then((result) =>
        notify(
          result === "started"
            ? k("startLearningOpened")
            : `${k("startLearningPolicyOff")} (SONG_KNOWLEDGE_DENIED)`,
        ),
      )
      .catch(() => notify(`${k("startLearningFailed")} (SONG_KNOWLEDGE_UNAVAILABLE)`))
      .finally(() => setStarting(false));
  }, [start, notify, k]);
  let detail = view.detail ? k(view.detail) : "";
  if (view.kind === "enrolled" && snapshot) {
    const waiting = snapshot.proposals.filter((row) => row.decision === "pending").length;
    detail = `${snapshot.latestCapture?.learningEligible ? k("learningEvidence") : k("learningNoEvidence")} · ${
      waiting > 0 ? k("learningWaiting", { count: waiting }) : k("learningNoneWaiting")
    }`;
  }
  const alert = view.kind === "host-cannot-enroll" || view.kind === "unavailable";
  return (
    <View
      style={styles.notice}
      testID="learning-status"
      accessibilityRole={alert ? "alert" : undefined}
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.text}>{k(view.headline)}</Text>
      {!!detail && (
        <Text style={styles.muted}>{view.code ? `${detail} (${view.code})` : detail}</Text>
      )}
      {view.canStartNew && start && (
        <View style={styles.section}>
          <Button disabled={starting} onPress={onStart}>
            {k("startLearning")}
          </Button>
          <Text style={styles.muted}>{k("startLearningHint")}</Text>
        </View>
      )}
    </View>
  );
}
