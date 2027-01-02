import { useCallback, useRef } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { useBrowserSignIn } from "./use-sign-in";

type SignIn = ReturnType<typeof useBrowserSignIn>;

function SignInForm({
  request,
  onAnswer,
}: {
  request: NonNullable<SignIn["signIn"]>;
  onAnswer: SignIn["answer"];
}) {
  const { t } = useTranslation();
  const username = useRef("");
  const password = useRef("");
  const setUsername = useCallback((value: string) => {
    username.current = value;
  }, []);
  const setPassword = useCallback((value: string) => {
    password.current = value;
  }, []);
  const submit = useCallback(() => {
    onAnswer(request.id, { username: username.current, password: password.current });
  }, [onAnswer, request.id]);
  const cancel = useCallback(() => onAnswer(request.id, null), [onAnswer, request.id]);
  return (
    <View style={styles.bar} testID="browser-sign-in">
      <Text style={styles.title}>{t("browserPage.signInTitle", { origin: request.origin })}</Text>
      {request.retry ? (
        <Text accessibilityRole="alert" style={styles.note}>
          {t("browserPage.signInRetry")}
        </Text>
      ) : null}
      <FormTextInput
        accessibilityLabel={t("browserPage.username")}
        placeholder={t("browserPage.username")}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        initialValue=""
        onChangeText={setUsername}
        onSubmitEditing={submit}
      />
      <FormTextInput
        accessibilityLabel={t("browserPage.password")}
        placeholder={t("browserPage.password")}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        initialValue=""
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      <View style={styles.actions}>
        <Button variant="ghost" size="sm" onPress={cancel}>
          {t("browserPage.cancel")}
        </Button>
        <Button size="sm" onPress={submit}>
          {t("browserPage.signIn")}
        </Button>
      </View>
    </View>
  );
}

/** Sits above the page, not over it: the page itself is drawn over its placeholder. */
export function BrowserSignInBar({ access, hidden }: { access: SignIn; hidden: boolean }) {
  const { t } = useTranslation();
  if (hidden) return null;
  return (
    <>
      {access.certificate ? (
        <View style={styles.certificate} testID="browser-certificate">
          <Text style={styles.note}>
            {t("browserPage.certificateRefused", { site: access.certificate.site })}
          </Text>
          <Button variant="ghost" size="sm" onPress={access.openAnyway}>
            {t("browserPage.certificateOpen")}
          </Button>
        </View>
      ) : null}
      {access.signIn ? (
        // A new challenge starts with empty fields.
        <SignInForm key={access.signIn.id} request={access.signIn} onAnswer={access.answer} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  certificate: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[2] },
}));
