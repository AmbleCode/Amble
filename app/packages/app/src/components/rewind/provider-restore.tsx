import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";

/**
 * The way past a refused review: the provider restores the files itself. It takes two presses, the
 * second under a warning, and nothing here runs on its own.
 */
export function ProviderRestore({
  busy,
  compact,
  onConfirm,
}: {
  busy: boolean;
  compact: boolean;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState(false);
  const choose = useCallback(() => setChosen(true), []);
  const cancel = useCallback(() => setChosen(false), []);
  const size = compact ? "md" : "sm";
  if (!chosen) {
    return (
      <Button
        size={size}
        variant="outline"
        disabled={busy}
        onPress={choose}
        testID="rewind-provider-choose"
      >
        {t("rewind.provider.choose", { defaultValue: "Use the provider's file rewind" })}
      </Button>
    );
  }
  return (
    <View style={styles.warning} testID="rewind-provider-warning">
      <Text style={styles.text}>
        {t("rewind.provider.warning", {
          defaultValue:
            "The provider restores the files itself. It can overwrite or delete edits you made later, including work you have not committed. Amble cannot show what will change first and keeps no recovery copy.",
        })}
      </Text>
      <Button
        size={size}
        variant="default"
        disabled={busy}
        onPress={cancel}
        testID="rewind-provider-cancel"
      >
        {t("common.actions.cancel", { defaultValue: "Cancel" })}
      </Button>
      <Button
        size={size}
        variant="outline"
        disabled={busy}
        onPress={onConfirm}
        testID="rewind-provider-confirm"
      >
        {t("rewind.provider.confirm", { defaultValue: "Overwrite files" })}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  warning: { gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
