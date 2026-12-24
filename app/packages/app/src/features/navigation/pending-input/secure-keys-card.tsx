import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import X from "lucide-react-native/icons/x";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { FormTextInput } from "@/components/ui/form-field";
import type { Theme } from "@/styles/theme";
import type { AgentPermissionResponse } from "@getpaseo/protocol/agent-types";
import { buildSecureKeysSubmit, type SecureKeyField, type SecureKeysPrompt } from "./secure-keys";

const ThemedXIcon = withUnistyles(X);
const ThemedEyeIcon = withUnistyles(Eye);
const ThemedEyeOffIcon = withUnistyles(EyeOff);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface SecureKeysCardProps {
  prompt: SecureKeysPrompt;
  reason: string;
  disabled: boolean;
  feedback: string | null;
  onRespond: (response: AgentPermissionResponse) => void;
}

/**
 * Private key entry. Values live only in this component's state and travel once, in the permission
 * response, to the host; they are not drafted, persisted or shown in the chat.
 */
export function SecureKeysCard({
  prompt,
  reason,
  disabled,
  feedback,
  onRespond,
}: SecureKeysCardProps) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState<ReadonlyMap<string, string>>(() => new Map());
  const response = useMemo(() => buildSecureKeysSubmit(prompt, typed), [prompt, typed]);
  const change = useCallback(
    (name: string, value: string) => setTyped((current) => new Map(current).set(name, value)),
    [],
  );
  const submit = useCallback(() => {
    if (disabled || !response) return;
    onRespond(response);
  }, [disabled, onRespond, response]);
  const dismiss = useCallback(() => {
    if (disabled) return;
    onRespond({ behavior: "deny", selectedActionId: "dismiss" });
  }, [disabled, onRespond]);

  return (
    <View style={styles.container} testID="secure-keys-card">
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>{t("secureKeys.title")}</Text>
          <Text style={styles.muted}>{reason}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("secureKeys.dismiss")}
          testID="secure-keys-dismiss"
          onPress={dismiss}
          disabled={disabled}
          hitSlop={8}
          style={styles.iconButton}
        >
          <ThemedXIcon size={16} uniProps={mutedIcon} />
        </Pressable>
      </View>
      {prompt.fields.map((field) => (
        <KeyField key={field.name} field={field} disabled={disabled} onChange={change} />
      ))}
      <Text style={styles.muted}>{t("secureKeys.savedTo")}</Text>
      <Text style={styles.path} testID="secure-keys-path" selectable>
        {prompt.path}
      </Text>
      {prompt.gitTracks ? (
        <Text style={styles.warning} testID="secure-keys-git-warning">
          {t("secureKeys.gitTracks")}
        </Text>
      ) : null}
      <Button
        variant="default"
        testID="secure-keys-submit"
        disabled={disabled || !response}
        onPress={submit}
      >
        {t("secureKeys.save")}
      </Button>
      {feedback ? (
        <Text accessibilityRole="alert" style={styles.muted}>
          {feedback}
        </Text>
      ) : null}
    </View>
  );
}

function KeyField({
  field,
  disabled,
  onChange,
}: {
  field: SecureKeyField;
  disabled: boolean;
  onChange: (name: string, value: string) => void;
}) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const toggle = useCallback(() => setShown((value) => !value), []);
  const changeText = useCallback(
    (value: string) => onChange(field.name, value),
    [field.name, onChange],
  );
  const Icon = shown ? ThemedEyeOffIcon : ThemedEyeIcon;
  return (
    <View style={styles.field}>
      <Text style={styles.name}>{field.name}</Text>
      {field.description ? <Text style={styles.muted}>{field.description}</Text> : null}
      <View style={styles.inputRow}>
        <FormTextInput
          accessibilityLabel={field.name}
          testID={`secure-keys-value-${field.name}`}
          onChangeText={changeText}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          textContentType="none"
          autoComplete="off"
          maxLength={16384}
          editable={!disabled}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(shown ? "secureKeys.hide" : "secureKeys.show", {
            name: field.name,
          })}
          testID={`secure-keys-reveal-${field.name}`}
          onPress={toggle}
          disabled={disabled}
          hitSlop={8}
          style={styles.iconButton}
        >
          <Icon size={16} uniProps={mutedIcon} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    marginVertical: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.spacing[2],
    borderWidth: 1,
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.border,
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  headerText: { flex: 1, gap: theme.spacing[1] },
  title: { fontSize: theme.fontSize.base, lineHeight: 22, color: theme.colors.foreground },
  muted: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  warning: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  path: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  field: { gap: theme.spacing[1] },
  name: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: theme.spacing[2],
    backgroundColor: theme.colors.surface2,
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    color: theme.colors.foreground,
  },
  iconButton: { padding: theme.spacing[2] },
}));
