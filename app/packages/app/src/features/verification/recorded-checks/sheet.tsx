import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { RecordingModel } from "./model";

export function RecordedChecksSheet({
  model,
  visible,
  context,
  disabledReason,
  onClose,
}: {
  model: RecordingModel;
  visible: boolean;
  context: string;
  disabledReason: string | null;
  onClose(): void;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const subtitleStyle = styles.note;
  const header = useMemo(
    () => ({
      title: t("recordedChecks.title", { defaultValue: "Record app flow" }),
      subtitle: <Text style={subtitleStyle}>{context}</Text>,
    }),
    [context, t, subtitleStyle],
  );
  const start = useCallback(() => {
    void model.start();
  }, [model]);
  const stop = useCallback(() => {
    void model.stop();
  }, [model]);
  const review = useCallback(() => {
    void model.review();
  }, [model]);
  const save = useCallback(() => {
    void model.save();
  }, [model]);
  const run = useCallback(() => {
    void model.run();
  }, [model]);
  const another = useCallback(() => model.newRecording(), [model]);
  const unavailable = Boolean(disabledReason);
  return (
    <AdaptiveModalSheet
      visible={visible}
      webOverlay
      onClose={onClose}
      header={header}
      testID="recorded-checks-sheet"
    >
      <View style={styles.root}>
        <Text style={styles.note}>
          {t("recordedChecks.explanation", {
            defaultValue:
              "Record in Playwright’s separate Chromium window, then review and save a project test. Your preview sign-in is not copied. Nothing runs when this sheet opens.",
          })}
        </Text>
        <Text style={styles.note}>
          {t("recordedChecks.privacy", {
            defaultValue:
              "Recording performs your actions in the app and can include entered values in source. Use test data. The recorder is not a network sandbox.",
          })}
        </Text>
        <Text style={styles.note}>
          {t("recordedChecks.setup", {
            defaultValue:
              "This project needs installed @playwright/test, Chromium and a test script of exactly playwright test. Recording has a 30 minute limit. Missing tools are reported in the recorder terminal; Amble installs nothing.",
          })}
        </Text>
        {disabledReason ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {disabledReason}
          </Text>
        ) : null}
        {state.error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {state.error}
          </Text>
        ) : null}
        {state.feedback ? (
          <Text accessibilityLiveRegion="polite" style={styles.note}>
            {state.feedback}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {!state.id ? (
            <Button
              size={size}
              onPress={start}
              disabled={unavailable || state.busy}
              loading={state.phase === "starting"}
              testID="recorded-checks-start"
            >
              {t("recordedChecks.start", { defaultValue: "Start recording" })}
            </Button>
          ) : null}
          {(state.phase === "recording" || state.phase === "stopped") && state.terminalId ? (
            <Button size={size} variant="outline" onPress={stop} testID="recorded-checks-stop">
              {t("recordedChecks.stop", { defaultValue: "Stop recording" })}
            </Button>
          ) : null}
          {state.id ? (
            <Button
              size={size}
              variant="outline"
              onPress={review}
              disabled={unavailable || state.busy}
              testID="recorded-checks-review"
            >
              {t("recordedChecks.review", { defaultValue: "Review generated test" })}
            </Button>
          ) : null}
        </View>
        {state.source ? (
          <>
            <Field
              label={t("recordedChecks.source", {
                defaultValue: "Generated test — review before saving",
              })}
            >
              <FormTextInput
                key={state.id}
                initialValue={state.source}
                resetKey={state.sourceRevision}
                onChangeText={model.setSource}
                multiline
                maxLength={128 * 1024}
                editable={!state.busy}
                accessibilityLabel="Generated test source"
                style={styles.code}
              />
            </Field>
            <Field
              label={t("recordedChecks.destination", { defaultValue: "New project test file" })}
              hint={t("recordedChecks.destinationHint", {
                defaultValue:
                  "Relative .spec.ts path in an existing test folder. Existing files are never overwritten.",
              })}
            >
              <FormTextInput
                initialValue={state.path}
                onChangeText={model.setPath}
                editable={!state.busy}
                accessibilityLabel="Recorded check file"
              />
            </Field>
            <View style={styles.actions}>
              <Button
                size={size}
                onPress={save}
                disabled={unavailable || state.busy || Boolean(state.saved)}
                testID="recorded-checks-save"
              >
                {t("recordedChecks.save", { defaultValue: "Save check" })}
              </Button>
              {state.saved ? (
                <Button
                  size={size}
                  variant="outline"
                  onPress={run}
                  disabled={unavailable || state.busy}
                  testID="recorded-checks-run"
                >
                  {t("recordedChecks.run", { defaultValue: "Run saved check" })}
                </Button>
              ) : null}
              {state.saved ? (
                <Button size={size} variant="outline" onPress={another} disabled={state.busy}>
                  {t("recordedChecks.another", { defaultValue: "Record another flow" })}
                </Button>
              ) : null}
            </View>
          </>
        ) : null}
        <Text style={styles.note}>
          {t("recordedChecks.results", {
            defaultValue:
              "Selected-file runs use the existing Tests terminal and Review result. Project configuration can run setup code. Recording and saving do not certify a passing check.",
          })}
        </Text>
        <Button size={size} variant="outline" onPress={onClose}>
          {t("common.close", { defaultValue: "Close" })}
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3], padding: theme.spacing[4] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  code: { minHeight: 180, maxHeight: 320 },
}));
