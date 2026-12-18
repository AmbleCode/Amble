import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import type { Theme } from "@/styles/theme";
import type { AgentPermissionResponse } from "@getpaseo/protocol/agent-types";
import {
  buildSiteLoginRemember,
  buildSiteLoginSubmit,
  type SiteLoginCredentialsPrompt,
  type SiteLoginRememberPrompt,
} from "./site-login";

const ThemedXIcon = withUnistyles(X);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface SiteLoginCredentialsCardProps {
  prompt: SiteLoginCredentialsPrompt;
  reason: string;
  disabled: boolean;
  feedback: string | null;
  onRespond: (response: AgentPermissionResponse) => void;
}

/**
 * Private sign-in card. Credentials live only in this component's state and travel once, in the
 * permission response, to the host; they are not drafted, persisted or shown in the chat.
 */
export function SiteLoginCredentialsCard({
  prompt,
  reason,
  disabled,
  feedback,
  onRespond,
}: SiteLoginCredentialsCardProps) {
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const submitResponse = buildSiteLoginSubmit({ username, password });

  const submit = useCallback(() => {
    if (disabled || !submitResponse) return;
    onRespond(submitResponse);
  }, [disabled, onRespond, submitResponse]);
  const signInOnPage = useCallback(() => {
    if (disabled) return;
    onRespond({ behavior: "allow", selectedActionId: "page" });
  }, [disabled, onRespond]);
  const dismiss = useCallback(() => {
    if (disabled) return;
    onRespond({ behavior: "deny", selectedActionId: "dismiss", message: "Dismissed by user" });
  }, [disabled, onRespond]);

  return (
    <View style={styles.container} testID="site-login-card">
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>
            {t("siteLogin.title", { defaultValue: "Sign in to {{host}}", host: prompt.host })}
          </Text>
          <Text style={styles.subtitle}>{reason}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("siteLogin.dismiss", { defaultValue: "Dismiss" })}
          testID="site-login-dismiss"
          onPress={dismiss}
          disabled={disabled}
          hitSlop={8}
          style={styles.close}
        >
          <ThemedXIcon size={16} uniProps={mutedIcon} />
        </Pressable>
      </View>
      <EditingTextInput
        accessibilityLabel={t("siteLogin.username", { defaultValue: "Email or username" })}
        testID="site-login-username"
        placeholder={t("siteLogin.username", { defaultValue: "Email or username" })}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="username"
        autoComplete="username"
        maxLength={512}
        editable={!disabled}
        style={styles.input}
      />
      <EditingTextInput
        accessibilityLabel={t("siteLogin.password", { defaultValue: "Password" })}
        testID="site-login-password"
        placeholder={t("siteLogin.password", { defaultValue: "Password" })}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="password"
        autoComplete="current-password"
        maxLength={4096}
        editable={!disabled}
        onSubmitEditing={submit}
        style={styles.input}
      />
      <Button
        variant="default"
        testID="site-login-submit"
        disabled={disabled || !submitResponse}
        onPress={submit}
      >
        {t("siteLogin.continue", { defaultValue: "Continue" })}
      </Button>
      {prompt.page ? (
        <Button variant="ghost" testID="site-login-page" disabled={disabled} onPress={signInOnPage}>
          {t("siteLogin.signInOnPage", { defaultValue: "Sign in on the page" })}
        </Button>
      ) : null}
      {prompt.notice ? <Text style={styles.notice}>{prompt.notice}</Text> : null}
      {feedback ? (
        <Text accessibilityRole="alert" style={styles.notice}>
          {feedback}
        </Text>
      ) : null}
    </View>
  );
}

export interface SiteLoginRememberCardProps {
  prompt: SiteLoginRememberPrompt;
  disabled: boolean;
  feedback: string | null;
  onRespond: (response: AgentPermissionResponse) => void;
}

/**
 * "Remember this sign-in?" with an optional authenticator setup key. The setup key travels once
 * in the permission response and is encrypted on the host with the login; it never enters chat.
 */
export function SiteLoginRememberCard({
  prompt,
  disabled,
  feedback,
  onRespond,
}: SiteLoginRememberCardProps) {
  const { t } = useTranslation();
  const [totpSecret, setTotpSecret] = useState("");
  const remember = useCallback(() => {
    if (disabled) return;
    onRespond(buildSiteLoginRemember({ totpSecret }));
  }, [disabled, onRespond, totpSecret]);
  const notNow = useCallback(() => {
    if (disabled) return;
    onRespond({ behavior: "deny", selectedActionId: "not_now" });
  }, [disabled, onRespond]);
  return (
    <View style={styles.container} testID="site-login-remember-card">
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>
            {t("siteLogin.rememberTitle", {
              defaultValue: "Remember your sign-in for {{host}}?",
              host: prompt.host,
            })}
          </Text>
          <Text style={styles.subtitle}>
            {t("siteLogin.rememberBody", {
              defaultValue:
                "Stored encrypted on this computer and used only for this site. Remove it any time in Settings.",
            })}
          </Text>
        </View>
      </View>
      <EditingTextInput
        accessibilityLabel={t("siteLogin.totpLabel", {
          defaultValue: "Authenticator setup key (optional)",
        })}
        testID="site-login-totp-secret"
        placeholder={t("siteLogin.totpPlaceholder", {
          defaultValue: "Paste setup key or otpauth:// link (optional)",
        })}
        onChangeText={setTotpSecret}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={512}
        editable={!disabled}
        style={styles.input}
      />
      {prompt.notice ? <Text style={styles.notice}>{prompt.notice}</Text> : null}
      <Button
        variant="default"
        testID="site-login-remember-submit"
        disabled={disabled}
        onPress={remember}
      >
        {t("siteLogin.rememberConfirm", { defaultValue: "Remember" })}
      </Button>
      <Button
        variant="ghost"
        testID="site-login-remember-not-now"
        disabled={disabled}
        onPress={notNow}
      >
        {t("siteLogin.rememberNotNow", { defaultValue: "Not now" })}
      </Button>
      {feedback ? (
        <Text accessibilityRole="alert" style={styles.notice}>
          {feedback}
        </Text>
      ) : null}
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
  subtitle: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  close: { padding: theme.spacing[1] },
  input: {
    borderRadius: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
  },
  notice: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
