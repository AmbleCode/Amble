import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openCliToolForm, type CliToolDraft } from "./tool-form-model";

/** Fresh mount per open. The parent injects the existing profile writer. */
export function CliToolFormSheet({
  initial,
  onSave,
  onClose,
}: {
  initial: CliToolDraft;
  onSave: (draft: CliToolDraft) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [model] = useState(() => openCliToolForm(initial, onSave));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  useEffect(() => {
    model.activate();
    return () => model.close();
  }, [model]);
  const header = useMemo(() => ({ title: t("settings.host.cliAgents.addProjectCli") }), [t]);
  const submit = useCallback(async () => {
    if (await model.submit()) onClose();
  }, [model, onClose]);
  const close = useCallback(() => {
    if (!model.getState().pending) onClose();
  }, [model, onClose]);
  const size = compact ? "md" : "sm";
  return (
    <AdaptiveModalSheet
      visible
      header={header}
      onClose={close}
      desktopMaxWidth={480}
      testID="cli-tool-form"
    >
      <View style={styles.body} testID="cli-tool-form-fields">
        <Field
          label={t("settings.host.cliAgents.toolName")}
          error={state.nameError ? t("settings.host.cliAgents.nameRequired") : null}
        >
          <FormTextInput
            size={size}
            initialValue={initial.name}
            onChangeText={model.setName}
            accessibilityLabel={t("settings.host.cliAgents.toolName")}
            placeholder="Codex"
            maxLength={80}
            editable={!state.pending}
            autoFocus
            autoCorrect={false}
          />
        </Field>
        <Field
          label={t("settings.host.cliAgents.commandPrefix")}
          error={state.commandError ? t("settings.host.cliAgents.commandRequired") : null}
        >
          <FormTextInput
            size={size}
            initialValue={initial.command}
            onChangeText={model.setCommand}
            accessibilityLabel={t("settings.host.cliAgents.commandPrefix")}
            placeholder="codex"
            maxLength={512}
            editable={!state.pending}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={submit}
          />
        </Field>
        {state.saveError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t("settings.host.cliAgents.saveFailed")}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button size={size} variant="outline" onPress={close} disabled={state.pending}>
            {t("common.actions.cancel")}
          </Button>
          <Button size={size} variant="default" onPress={submit} disabled={state.pending}>
            {t(
              state.pending ? "settings.host.cliAgents.saving" : "settings.host.cliAgents.saveCli",
            )}
          </Button>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { padding: theme.spacing[6], gap: theme.spacing[4] },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[2] },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
