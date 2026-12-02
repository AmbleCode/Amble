import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import type { GitReplayState } from "@getpaseo/protocol/git-tools";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SavedReplayRows } from "./replay-plan-sheet";
import { replayActionReason } from "./replay-actions";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
export function GitReplaySavedSheet({
  reviewed,
  runtimeSupported,
  available,
  visible,
  onStart,
  onClose,
}: {
  reviewed: GitReplayState;
  runtimeSupported: boolean;
  available: boolean;
  visible: boolean;
  onStart: (state: GitReplayState) => void;
  onClose: () => void;
}) {
  const copy = useGitToolsCopy();
  const start = useCallback(() => onStart(reviewed), [onStart, reviewed]);
  const reason = replayActionReason(reviewed, "start", { plans: true, runtime: runtimeSupported });
  const header = useMemo(() => ({ title: copy("Review saved rewrite") }), [copy]);
  const footer = useMemo(
    () => (
      <View style={[styles.footer, styles.replaySheetFooter]}>
        {reason ? <Text style={styles.muted}>{copy(reason)}</Text> : null}
        <Text style={[styles.muted, styles.replaySheetText]} testID="git-replay-review-effect">
          {copy(
            "Review the actual saved steps before confirming Start. Git commits and files are unchanged until Start.",
          )}
        </Text>
        <View style={styles.actions}>
          <Button variant="ghost" onPress={onClose}>
            {copy("Cancel")}
          </Button>
          {runtimeSupported ? (
            <Button onPress={start} disabled={!available || !!reason}>
              {copy("Review Start")}
            </Button>
          ) : null}
        </View>
      </View>
    ),
    [copy, reason, onClose, runtimeSupported, start, available],
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      footer={footer}
      testID="git-replay-saved-sheet"
    >
      {reviewed.plan ? <SavedReplayRows plan={reviewed.plan} /> : null}
    </AdaptiveModalSheet>
  );
}
