import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { AgUiProviderViewWire } from "@getpaseo/protocol/ag-ui-providers";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { useAgUiProviders } from "@/features/providers/ag-ui-settings";
import { settingsStyles } from "@/styles/settings";

/**
 * The write-only key editor for a connected Bot. It is loaded only when a person opens it, so the
 * sheet's module graph stays out of every screen that never asks for a key.
 */
export default function BotKeySheet({
  provider,
  model,
  onClose,
}: {
  provider: AgUiProviderViewWire;
  model: ReturnType<typeof useAgUiProviders>;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const header = useMemo(() => ({ title: t("Key") }), [t]);
  const save = useCallback(() => {
    const value = draft.trim();
    if (!value) {
      setError(t("Enter the key your agent expects."));
      return;
    }
    setError(null);
    void model.setKey(provider.id, value).then((ok) => {
      if (ok) onClose();
      else setError(t("Could not save the key. Nothing changed."));
      return undefined;
    });
  }, [draft, model, onClose, provider.id, t]);
  const remove = useCallback(() => {
    setError(null);
    void model.clearKey(provider.id).then(() => onClose());
  }, [model, onClose, provider.id]);
  return (
    <AdaptiveModalSheet visible onClose={onClose} header={header} testID="song-settings-key-sheet">
      <View style={styles.form}>
        <Text style={settingsStyles.rowHint}>
          {t(
            "Write-only: the computer never sends a saved key back. Saving a new one replaces it.",
          )}
        </Text>
        <Field label={t("New key")} error={error ?? undefined}>
          <FormTextInput
            accessibilityLabel={t("New key")}
            initialValue=""
            onChangeText={setDraft}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            testID="song-settings-key-input"
          />
        </Field>
        <View style={styles.actions}>
          <Button variant="default" disabled={model.pending !== null} onPress={save}>
            {t("Save key")}
          </Button>
          {provider.hasCredential ? (
            <Button variant="outline" disabled={model.pending !== null} onPress={remove}>
              {t("Remove key")}
            </Button>
          ) : null}
          <Button variant="ghost" onPress={onClose}>
            {t("Cancel")}
          </Button>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[4] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
