import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";

export function OwnerDeviceInvitationForm({
  label,
  onLabel,
  busy,
  issued,
  onApprove,
  limited = false,
  description,
  disabled = false,
}: {
  label: string;
  onLabel: (value: string) => void;
  busy: boolean;
  issued: boolean;
  onApprove: () => void;
  /** A limited device (ADR-0426), whose access is what the switches above say. */
  limited?: boolean;
  /** Overrides the default explanation while choosing a permission set. */
  description?: string;
  /** Refuses creation while the chosen permission set cannot make an invitation. */
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.stack}>
      <Text style={styles.text}>
        {description ??
          t(limited ? "deviceList.add.limitedFormText" : "deviceList.add.ownerFormText")}
      </Text>
      <Text style={styles.heading}>{t("deviceList.add.stepName")}</Text>
      <EditingTextInput
        accessibilityLabel={t(
          limited ? "deviceList.add.limitedNameLabel" : "deviceList.add.fullNameLabel",
        )}
        maxLength={80}
        editable={!busy}
        placeholder={t("deviceList.add.namePlaceholder")}
        initialValue={label}
        onChangeText={onLabel}
        style={styles.input}
      />
      <Button
        testID="pair-device-owner-create"
        disabled={busy || disabled || !label.trim()}
        onPress={onApprove}
      >
        {t(issued ? "deviceList.add.createNewLink" : "deviceList.add.createLink")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  heading: { color: theme.colors.foreground, fontWeight: theme.fontWeight.semibold },
  text: { color: theme.colors.foreground },
  input: {
    color: theme.colors.foreground,
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    minWidth: 0,
  },
}));
