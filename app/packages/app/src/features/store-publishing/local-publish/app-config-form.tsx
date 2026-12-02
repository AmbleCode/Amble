import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import { StyleSheet } from "react-native-unistyles";
import { configurationFrom } from "./local-publish-model";
import type { LocalDraft } from "./local-publish-model";

export function AppConfigForm({
  draft,
  change,
  disabled,
  existing = false,
}: {
  draft: LocalDraft;
  change(patch: Partial<LocalDraft>): void;
  disabled: boolean;
  existing?: boolean;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const fieldHandlers = useMemo(
    () => ({
      name: (value: string) => change({ name: value }),
      appId: (value: string) => change({ appId: value }),
      outputDirectory: (value: string) => change({ outputDirectory: value }),
      command: (value: string) => change({ command: value }),
      args: (value: string) => change({ args: value }),
      start: (value: string) => change({ start: value }),
      startArgs: (value: string) => change({ startArgs: value }),
      healthPath: (value: string) => change({ healthPath: value }),
      minutes: (value: string) => change({ minutes: value }),
    }),
    [change],
  );
  const field = (
    key:
      | "name"
      | "appId"
      | "outputDirectory"
      | "command"
      | "args"
      | "start"
      | "startArgs"
      | "healthPath"
      | "minutes",
    label: string,
  ) => {
    return (
      <Field label={label} key={key}>
        <FormTextInput
          key={key}
          size={size}
          initialValue={draft[key]}
          onChangeText={fieldHandlers[key]}
          editable={!disabled && !(key === "appId" && existing)}
          accessibilityLabel={label}
          testID={`local-publish-${key}`}
        />
      </Field>
    );
  };
  const modeChange = useCallback((mode: LocalDraft["mode"]) => change({ mode }), [change]);
  const toggleFallback = useCallback(
    () => change({ spaFallback: !draft.spaFallback }),
    [change, draft.spaFallback],
  );
  const cadenceChange = useCallback(
    (value: string) => change({ repeat: value === "repeat" }),
    [change],
  );
  const modes = useMemo(
    () => [
      { value: "static" as const, label: t("storePublishTools.local.form.modeWebsite"), disabled },
      { value: "server" as const, label: t("storePublishTools.local.form.modeServer"), disabled },
      { value: "files" as const, label: t("storePublishTools.local.form.modeFiles"), disabled },
    ],
    [disabled, t],
  );
  const cadences = useMemo(
    () => [
      { value: "manual", label: t("storePublishTools.local.form.cadenceManual"), disabled },
      { value: "repeat", label: t("storePublishTools.local.form.cadenceRepeat"), disabled },
    ],
    [disabled, t],
  );
  const config = configurationFrom(draft).config;
  return (
    <View style={styles.root}>
      {field("name", t("storePublishTools.local.form.appName"))}
      {field("appId", t("storePublishTools.local.form.appId"))}
      <SegmentedControl value={draft.mode} onValueChange={modeChange} options={modes} />
      {field("outputDirectory", t("storePublishTools.local.form.outputFolder"))}
      {field("command", t("storePublishTools.local.form.buildExecutable"))}
      {field("args", t("storePublishTools.local.form.buildArgs"))}
      {config?.buildCommand ? (
        <Text style={styles.text} testID="local-publish-invocation">
          {t("storePublishTools.local.form.buildInvocation", {
            command: JSON.stringify(config.buildCommand.command),
            args: JSON.stringify(config.buildCommand.args),
          })}
        </Text>
      ) : null}
      {config?.mode === "server" ? (
        <Text style={styles.text}>
          {t("storePublishTools.local.form.startInvocation", {
            command: JSON.stringify(config.startCommand.command),
            args: JSON.stringify(config.startCommand.args),
          })}
        </Text>
      ) : null}
      <Text style={styles.text}>
        {t("storePublishTools.local.form.noShell")}
      </Text>
      {draft.mode === "server" ? (
        <>
          {field("start", t("storePublishTools.local.form.startExecutable"))}
          {field("startArgs", t("storePublishTools.local.form.startArgs"))}
          {field("healthPath", t("storePublishTools.local.form.healthPath"))}
          <Text style={styles.text}>
            {t("storePublishTools.local.form.placeholders", {
              port: "{{port}}",
              host: "{{host}}",
            })}
          </Text>
        </>
      ) : null}
      {draft.mode === "static" ? (
        <Button variant="outline" onPress={toggleFallback} disabled={disabled}>
          {draft.spaFallback
            ? t("storePublishTools.local.form.spaOn")
            : t("storePublishTools.local.form.spaOff")}
        </Button>
      ) : null}
      <Field label={t("storePublishTools.local.form.automatic")}>
        <SegmentedControl
          value={draft.repeat ? "repeat" : "manual"}
          onValueChange={cadenceChange}
          options={cadences}
        />
      </Field>
      {draft.repeat ? field("minutes", t("storePublishTools.local.form.minutes")) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
