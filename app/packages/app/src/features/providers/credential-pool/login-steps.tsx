import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { copyToClipboard } from "@/utils/copy-to-clipboard";
import { openExternalUrl } from "@/utils/open-external-url";
import { createDevicePoller } from "./login-flow";
import { duplicateLabel, newEntries } from "./model";
import type { PoolController, PoolPayload } from "./pool-controller";

type LoginProvider = "anthropic" | "openai-codex";
type Login = NonNullable<PoolPayload["login"]>;

/** The same-account warning for entries an add just created. */
export function AddedNotice({
  before,
  after,
  message,
}: {
  before: readonly PoolEntrySummary[];
  after: readonly PoolEntrySummary[];
  message: string;
}) {
  const { t } = useTranslation();
  const warnings = newEntries(before, after)
    .map((entry) => duplicateLabel(entry, after))
    .filter((label): label is string => label !== null);
  return (
    <View style={styles.stack}>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {message}
      </Text>
      {warnings.map((label) => (
        <Text key={label} style={styles.warning} accessibilityRole="alert">
          {t("credentialPool.duplicate", { label })}
        </Text>
      ))}
    </View>
  );
}

type StartState =
  | { phase: "starting" }
  | { phase: "ready"; login: Login }
  | { phase: "failed"; message: string };

/** Starts one sign-in flow when mounted; `restart` begins a new one. Late answers are dropped. */
function useLoginStart(controller: PoolController, provider: LoginProvider) {
  const [state, setState] = useState<StartState>({ phase: "starting" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setState({ phase: "starting" });
    void (async () => {
      const result = await controller.run({ operation: "login-start", provider });
      if (!current) return;
      if (!result.ok) {
        setState({ phase: "failed", message: result.error });
      } else if (result.payload.login) {
        setState({ phase: "ready", login: result.payload.login });
      } else {
        setState({ phase: "failed", message: result.payload.diagnostic ?? "" });
      }
    })();
    return () => {
      current = false;
    };
  }, [controller, provider, attempt]);
  const restart = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, restart };
}

function LinkActions({ url }: { url: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const open = useCallback(() => void openExternalUrl(url), [url]);
  const copy = useCallback(() => {
    void copyToClipboard(url).then(() => setCopied(true));
  }, [url]);
  return (
    <View style={styles.actions}>
      <Button variant="default" onPress={open} testID="credential-pool-open-link">
        {t("credentialPool.login.openLink")}
      </Button>
      <Button variant="secondary" onPress={copy} testID="credential-pool-copy-link">
        {copied ? t("credentialPool.login.copied") : t("credentialPool.login.copyLink")}
      </Button>
    </View>
  );
}

/** The optional name for the new account; left empty, the host names it with the account email. */
function NameField({
  onChange,
  editable,
  testID,
}: {
  onChange: (value: string) => void;
  editable: boolean;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <Field label={t("credentialPool.naming.name")}>
      <FormTextInput
        initialValue=""
        onChangeText={onChange}
        placeholder={t("credentialPool.naming.placeholder")}
        maxLength={100}
        editable={editable}
        testID={testID}
      />
    </Field>
  );
}

/** A trimmed name, or nothing so the host chooses. */
function labelInput(name: string): { label?: string } {
  const label = name.trim().slice(0, 100);
  return label ? { label } : {};
}

function StartFailure({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.stack}>
      <Text style={styles.error} accessibilityRole="alert">
        {message || t("credentialPool.login.failed")}
      </Text>
      <Button onPress={onRetry}>{t("credentialPool.login.retry")}</Button>
    </View>
  );
}

export function ClaudeLoginStep({
  controller,
  entries,
  onDone,
}: {
  controller: PoolController;
  entries: readonly PoolEntrySummary[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { state, restart } = useLoginStart(controller, "anthropic");
  const before = useRef(entries).current;
  const code = useRef("");
  const name = useRef("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState<readonly PoolEntrySummary[] | null>(null);
  const flowId = state.phase === "ready" ? state.login.flowId : null;
  const setName = useCallback((value: string) => {
    name.current = value;
  }, []);
  const finish = useCallback(async () => {
    if (!flowId || pending) return;
    if (!code.current.trim()) {
      setError(t("credentialPool.login.errorCode"));
      return;
    }
    setPending(true);
    setError(null);
    const result = await controller.run({
      operation: "login-finish",
      flowId,
      code: code.current,
      ...labelInput(name.current),
    });
    setPending(false);
    if (!result.ok) setError(result.error);
    else if (result.payload.loginStatus === "added") setAdded(result.payload.entries);
    else setError(result.payload.diagnostic ?? t("credentialPool.login.failed"));
  }, [code, controller, flowId, pending, t]);
  const setCode = useCallback((value: string) => {
    code.current = value;
  }, []);

  if (added) {
    return (
      <View style={styles.form}>
        <AddedNotice before={before} after={added} message={t("credentialPool.login.added")} />
        <Button variant="default" onPress={onDone}>
          {t("credentialPool.sheet.done")}
        </Button>
      </View>
    );
  }
  if (state.phase === "starting") {
    return (
      <View style={styles.form}>
        <Text style={styles.text}>{t("credentialPool.login.starting")}</Text>
      </View>
    );
  }
  if (state.phase === "failed") {
    return (
      <View style={styles.form}>
        <StartFailure message={state.message} onRetry={restart} />
      </View>
    );
  }
  return (
    <View style={styles.form}>
      <Text style={styles.text}>{t("credentialPool.login.claudeSteps")}</Text>
      <LinkActions url={state.login.url} />
      <Field label={t("credentialPool.login.codeLabel")} error={error}>
        <FormTextInput
          initialValue=""
          onChangeText={setCode}
          placeholder={t("credentialPool.login.codePlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!pending}
          testID="credential-pool-claude-code"
        />
      </Field>
      <NameField onChange={setName} editable={!pending} testID="credential-pool-claude-name" />
      <Button variant="default" loading={pending} disabled={pending} onPress={finish}>
        {t("credentialPool.login.finish")}
      </Button>
    </View>
  );
}

type PollState =
  | { phase: "waiting" }
  | { phase: "added"; entries: readonly PoolEntrySummary[] }
  | { phase: "failed"; message: string | null; expired: boolean };

function CodexWaiting({
  controller,
  login,
  entries,
  onDone,
  onRestart,
}: {
  controller: PoolController;
  login: Login;
  entries: readonly PoolEntrySummary[];
  onDone: () => void;
  onRestart: () => void;
}) {
  const { t } = useTranslation();
  const before = useRef(entries).current;
  const [poll, setPoll] = useState<PollState>({ phase: "waiting" });
  const [copied, setCopied] = useState(false);
  // Read at each poll, so a name typed while waiting is used when the sign-in completes.
  const name = useRef("");
  const setName = useCallback((value: string) => {
    name.current = value;
  }, []);
  const { flowId, intervalSeconds } = login;
  useEffect(() => {
    const poller = createDevicePoller({
      flowId,
      intervalSeconds,
      finish: async (id) => {
        const result = await controller.run(
          { operation: "login-finish", flowId: id, ...labelInput(name.current) },
          { track: false },
        );
        return result.ok ? result.payload : null;
      },
      onAdded: (payload) => setPoll({ phase: "added", entries: payload.entries }),
      onFailed: (message, expired) => setPoll({ phase: "failed", message, expired }),
    });
    poller.start();
    // Closing the sheet, leaving this step or unmounting stops the timer.
    return () => poller.stop();
  }, [controller, flowId, intervalSeconds]);
  const copyCode = useCallback(() => {
    if (login.userCode) void copyToClipboard(login.userCode).then(() => setCopied(true));
  }, [login.userCode]);

  if (poll.phase === "added") {
    return (
      <View style={styles.form}>
        <AddedNotice
          before={before}
          after={poll.entries}
          message={t("credentialPool.login.added")}
        />
        <Button variant="default" onPress={onDone}>
          {t("credentialPool.sheet.done")}
        </Button>
      </View>
    );
  }
  if (poll.phase === "failed") {
    return (
      <View style={styles.form}>
        <StartFailure
          message={poll.expired ? t("credentialPool.login.expired") : (poll.message ?? "")}
          onRetry={onRestart}
        />
      </View>
    );
  }
  return (
    <View style={styles.form}>
      <Text style={styles.text}>{t("credentialPool.login.codexSteps")}</Text>
      {login.userCode ? (
        <View style={styles.stack}>
          <Text style={styles.muted}>{t("credentialPool.login.userCode")}</Text>
          <Text style={styles.userCode} selectable testID="credential-pool-user-code">
            {login.userCode}
          </Text>
          <Button variant="secondary" onPress={copyCode}>
            {copied ? t("credentialPool.login.copied") : t("credentialPool.login.copyCode")}
          </Button>
        </View>
      ) : null}
      <LinkActions url={login.url} />
      <NameField onChange={setName} editable testID="credential-pool-codex-name" />
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {t("credentialPool.login.waiting")}
      </Text>
    </View>
  );
}

export function CodexLoginStep({
  controller,
  entries,
  onDone,
}: {
  controller: PoolController;
  entries: readonly PoolEntrySummary[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { state, restart } = useLoginStart(controller, "openai-codex");
  if (state.phase === "starting") {
    return (
      <View style={styles.form}>
        <Text style={styles.text}>{t("credentialPool.login.starting")}</Text>
      </View>
    );
  }
  if (state.phase === "failed") {
    return (
      <View style={styles.form}>
        <StartFailure message={state.message} onRetry={restart} />
      </View>
    );
  }
  return (
    <CodexWaiting
      key={state.login.flowId}
      controller={controller}
      login={state.login}
      entries={entries}
      onDone={onDone}
      onRestart={restart}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[3], padding: theme.spacing[3] },
  stack: { gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  userCode: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["2xl"],
    fontWeight: theme.fontWeight.medium,
    letterSpacing: 2,
  },
}));
