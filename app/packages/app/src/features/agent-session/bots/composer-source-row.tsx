// The optional Source page row above a Bot's composer: a complete http(s) URL the chat is about,
// or nothing. Kept apart from the settings screen so a chat can show it without loading settings.
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import Link2 from "lucide-react-native/icons/link-2";
import X from "lucide-react-native/icons/x";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { validBotsSource } from "./composer-source";
import { useChordsStyles } from "./styles";

/** Why sending is off: the Source row holds something that is not a complete web address. */
export function BotsComposerSourceError({ value }: { value: string }) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  if (validBotsSource(value)) return null;
  return (
    <Text accessibilityRole="alert" style={styles.error}>
      {t("Enter a complete http or https source URL.")}
    </Text>
  );
}

export function BotsComposerSource({
  value,
  onChange,
}: {
  value: string;
  onChange(value: string): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [open, setOpen] = useState(Boolean(value));
  const toggle = useCallback(() => setOpen((current) => !current), []);
  const remove = useCallback(() => {
    onChange("");
    setOpen(false);
  }, [onChange]);
  const removeButton = useMemo(
    () => (
      <Button
        size={compact ? "md" : "sm"}
        variant="ghost"
        leftIcon={X}
        accessibilityLabel={t("Remove source")}
        onPress={remove}
      />
    ),
    [remove, t, compact],
  );
  return (
    <View style={styles.section}>
      {open || value ? (
        <Field label={t("Source")} trailing={removeButton}>
          <FormTextInput
            accessibilityLabel={t("Source page URL")}
            initialValue={value}
            maxLength={2048}
            onChangeText={onChange}
            autoCapitalize="none"
            keyboardType="url"
            placeholder="https://example.com/page"
          />
        </Field>
      ) : (
        <Button
          size={compact ? "md" : "sm"}
          variant="ghost"
          leftIcon={Link2}
          accessibilityLabel={t("Add source page link")}
          onPress={toggle}
        >
          {t("Source")}
        </Button>
      )}
    </View>
  );
}
