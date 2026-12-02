import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { SourceEditModel } from "./model";
import { sourceDiff } from "./source";

const messages: Record<string, string> = {
  VISUAL_SOURCE_PATH_UNSUPPORTED:
    "Choose an existing relative global CSS path, such as src/style.css. CSS modules and parent paths are unsupported.",
  VISUAL_SOURCE_FILE_UNSUPPORTED: "This slice requires a UTF-8 text stylesheet of at most 64 KB.",
  VISUAL_SOURCE_REVISION_UNAVAILABLE:
    "The host cannot guard this file revision. Update the host before editing.",
  VISUAL_SOURCE_STYLESHEET_NOT_LOADED:
    "That stylesheet is not loaded by this preview. Choose its exact global CSS path; source mapping is not inferred.",
  VISUAL_SOURCE_STYLESHEET_MISMATCH:
    "The loaded stylesheet does not match the reviewed project file. Wait for HMR or select the correct source file and review again.",
  VISUAL_SOURCE_PREVIEW_UNSUPPORTED: "Source edits require a supported local web preview.",
  VISUAL_SOURCE_TARGET_STALE:
    "The selected element changed or is no longer unique. Select it again and review a fresh edit.",
  VISUAL_SOURCE_CONFLICT:
    "The stylesheet changed after review. Open Files to review current changes; this edit did not overwrite them.",
  VISUAL_SOURCE_CHANGED_AFTER_WRITE:
    "The file changed after saving. Open Files to check its current contents before another edit.",
  VISUAL_SOURCE_SCOPE_CHANGED:
    "The project or preview changed. Return to the intended preview and select again.",
  VISUAL_SOURCE_CHECKPOINT_FAILED:
    "A checkpoint could not be created. Review host access and retry before saving.",
  VISUAL_SOURCE_LIMIT_EXCEEDED: "The proposed stylesheet exceeds the 64 KB limit.",
};
const statuses = {
  idle: "Choose the project stylesheet used by the selected preview element.",
  review: "Review the actual project-source addition below before applying.",
  saved: "Source saved. Preview verification has not completed.",
  verified: "Source saved and selected element styles verified in the current preview.",
  unverified:
    "Source saved, but the selected element does not yet match. Wait for HMR and check again, or revert. No preview reload was requested.",
  reverted: "Original source restored. Preview rendering after revert has not been verified.",
};

export function SourceEditSheet({
  model,
  onClose,
}: {
  model: SourceEditModel;
  onClose: () => void;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const header = useMemo(() => ({ title: "Review stylesheet edit" }), []);
  const compact = useIsCompactFormFactor();
  const proposal = state.proposal;
  const review = useCallback(() => {
    void model.review();
  }, [model]);
  const apply = useCallback(() => {
    void model.apply();
  }, [model]);
  const verify = useCallback(() => {
    void model.verify();
  }, [model]);
  const revert = useCallback(() => {
    void model.revert();
  }, [model]);
  const diff =
    proposal && state.saved
      ? sourceDiff(state.saved.content, proposal.before.content, proposal.path)
      : proposal?.diff;
  return (
    <AdaptiveModalSheet
      webOverlay
      visible
      onClose={onClose}
      header={header}
      testID="visual-source-review"
    >
      <View style={styles.root}>
        <Text style={styles.notice}>
          Selected element → explicit project stylesheet. This adds a global override using the
          selected Amble tokens; existing rules and tokens remain intact.
        </Text>
        <Field
          label="Project stylesheet"
          hint="Exact relative path loaded by this local preview. No framework source location is guessed."
        >
          <FormTextInput
            accessibilityLabel="Project stylesheet"
            placeholder="src/style.css"
            size={compact ? "md" : "sm"}
            onChangeText={model.setPath}
            editable={!state.busy && !state.saved}
          />
        </Field>
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {statuses[state.status]}
        </Text>
        {state.error ? (
          <Text
            accessibilityRole="alert"
            style={styles.notice}
          >{`${state.error}: ${messages[state.error] ?? "The operation could not complete. Check Files and host access before retrying."}`}</Text>
        ) : null}
        {diff ? (
          <View style={styles.review}>
            <Text style={styles.notice}>
              {state.saved ? "Revert review" : "Proposed source diff"}
            </Text>
            <Text selectable style={styles.diff}>
              {diff}
            </Text>
          </View>
        ) : null}
        <View style={styles.actions}>
          {!state.saved ? (
            <>
              <Button
                variant={proposal ? "outline" : "default"}
                size="sm"
                disabled={state.busy || !state.path}
                onPress={review}
              >
                Review stylesheet
              </Button>
              {proposal ? (
                <Button variant="default" size="sm" disabled={state.busy} onPress={apply}>
                  Apply reviewed CSS
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" disabled={state.busy} onPress={verify}>
                Check preview styles
              </Button>
              <Button variant="outline" size="sm" disabled={state.busy} onPress={revert}>
                Revert reviewed CSS
              </Button>
            </>
          )}
        </View>
        {state.busy ? (
          <Text style={styles.notice}>Checking the selected project and preview…</Text>
        ) : null}
        <Text style={styles.notice}>
          Files retains its editor, unsaved drafts and checkpoint history. A newer source revision
          blocks both apply and revert.
        </Text>
      </View>
    </AdaptiveModalSheet>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[4] },
  notice: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  review: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  diff: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
