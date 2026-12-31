import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import KeyRound from "lucide-react-native/icons/key-round";
import type { PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import { DIRECT_KEY_SOURCES } from "@getpaseo/protocol/direct-key-sources";
import { NATIVE_ACCOUNT_LABELS } from "@getpaseo/protocol/native-cli-accounts";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { useProviderIcon } from "@/components/provider-icons";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import type { Theme } from "@/styles/theme";
import { AddedNotice, ClaudeLoginStep, CodexLoginStep } from "./login-steps";
import { defaultLabel, providerTitle } from "./model";
import { backStep, signInStep, type PoolCliAgent, type Step } from "./sign-in-method";
import type { MissingAgent } from "./missing-agent";
import type { PoolController } from "./pool-controller";

/** The Connections screen's own flows, offered from the one Add account sheet. */
export interface PoolAddFlows {
  /** Save a key through the flow that checks it before turning it on. */
  apiKey(): void;
  /** Agents whose own CLI can sign in on this computer. */
  cliAgents: ReadonlyArray<{ id: string; label: string }>;
  cliSignIn(agent: string): void;
  /**
   * Add a Claude or Codex account as a provider copy and sign it in. When present this is the one
   * way to sign in to those two.
   */
  copySignIn?(agent: PoolCliAgent): void;
  /** Claude and Codex when the computer can also sign them in with their own CLI. */
  signInCliAgents?: readonly PoolCliAgent[];
  /** The agent program a sign-in for this pool provider needs, when it is not installed. */
  missingAgent?(provider: "anthropic" | "openai-codex"): MissingAgent | undefined;
}

interface AddAccountSheetProps {
  controller: PoolController;
  entries: readonly PoolEntrySummary[];
  flows?: PoolAddFlows;
  onClose: () => void;
}

/** One option per pool provider id. The pool keys by the model provider (`anthropic`, `openai`). */
function keyProviderOptions(): SelectFieldOption<string>[] {
  const seen = new Set<string>();
  const options: SelectFieldOption<string>[] = [];
  for (const source of DIRECT_KEY_SOURCES) {
    const id = source.modelProvider;
    if (seen.has(id)) continue;
    seen.add(id);
    options.push({
      id,
      value: id,
      label: providerTitle(id) === id ? source.label : providerTitle(id),
    });
  }
  return options;
}

function KeyStep({
  controller,
  entries,
  onDone,
}: Omit<AddAccountSheetProps, "onClose" | "flows"> & { onDone: () => void }) {
  const { t } = useTranslation();
  const options = useMemo(keyProviderOptions, []);
  const before = useRef(entries).current;
  const [provider, setProvider] = useState<string | null>(null);
  const [display, setDisplay] = useState<{ label: string } | null>(null);
  const name = useRef("");
  const apiKey = useRef("");
  const endpoint = useRef("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState<readonly PoolEntrySummary[] | null>(null);

  const choose = useCallback((value: string, next: { label: string }) => {
    setProvider(value);
    setDisplay(next);
  }, []);
  const setName = useCallback((value: string) => {
    name.current = value;
  }, []);
  const setKey = useCallback((value: string) => {
    apiKey.current = value;
  }, []);
  const setEndpoint = useCallback((value: string) => {
    endpoint.current = value;
  }, []);

  const save = useCallback(async () => {
    if (pending) return;
    if (!provider) return setError(t("credentialPool.key.errorProvider"));
    if (!apiKey.current.trim()) return setError(t("credentialPool.key.errorKey"));
    setPending(true);
    setError(null);
    const result = await controller.run({
      operation: "add-key",
      provider,
      label:
        name.current.trim() ||
        defaultLabel(provider, controller.getState().snapshot?.entries ?? before),
      apiKey: apiKey.current,
      ...(endpoint.current.trim() ? { baseUrl: endpoint.current.trim() } : {}),
    });
    setPending(false);
    // Input stays in the fields on every failure so it can be corrected and resent.
    if (!result.ok) setError(result.error);
    else if (result.payload.diagnostic) setError(result.payload.diagnostic);
    else setSaved(result.payload.entries);
  }, [before, controller, pending, provider, t]);

  if (saved) {
    return (
      <View style={styles.form}>
        <AddedNotice before={before} after={saved} message={t("credentialPool.key.saved")} />
        <Button variant="default" onPress={onDone}>
          {t("credentialPool.sheet.done")}
        </Button>
      </View>
    );
  }
  return (
    <View style={styles.form}>
      <SelectField
        label={t("credentialPool.key.provider")}
        value={provider}
        selectedDisplay={display}
        options={options}
        onChange={choose}
        placeholder={t("credentialPool.key.providerPlaceholder")}
        emptyText=""
        disabled={pending}
        testID="credential-pool-key-provider"
      />
      <Field label={t("credentialPool.key.name")}>
        <FormTextInput
          initialValue=""
          onChangeText={setName}
          placeholder={t("credentialPool.key.namePlaceholder")}
          editable={!pending}
        />
      </Field>
      <Field label={t("credentialPool.key.apiKey")}>
        <FormTextInput
          initialValue=""
          onChangeText={setKey}
          placeholder={t("credentialPool.key.apiKeyPlaceholder")}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          editable={!pending}
        />
      </Field>
      <Field label={t("credentialPool.key.endpoint")}>
        <FormTextInput
          initialValue=""
          onChangeText={setEndpoint}
          placeholder={t("credentialPool.key.endpointPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!pending}
        />
      </Field>
      <Text style={styles.muted}>{t("credentialPool.key.note")}</Text>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button variant="default" loading={pending} disabled={pending} onPress={save}>
        {t("credentialPool.key.save")}
      </Button>
    </View>
  );
}

const MARK_SIZE = 20;

function ProviderMark({ provider, color }: { provider: string; color?: string }) {
  const Icon = useProviderIcon(provider);
  return <Icon size={MARK_SIZE} color={color ?? "currentColor"} />;
}

const ThemedProviderMark = withUnistyles(ProviderMark);
const ThemedKeyMark = withUnistyles(KeyRound);
const markColor = (theme: Theme) => ({ color: theme.colors.foreground });

function optionStyle({ hovered }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.option, hovered && styles.optionHovered];
}

/**
 * One way to add an account: the provider's mark (a key for an API key), its name and what
 * choosing it does. Every row weighs the same; none is the emphasized choice.
 */
function AddOption({
  id,
  provider,
  title,
  hint,
  onPress,
}: {
  id: string;
  /** The provider whose mark identifies the row; without one the row shows a key. */
  provider?: string;
  title: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <PressHighlight
      style={optionStyle}
      highlightStyle={styles.optionPressed}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      testID={`credential-pool-choose-${id}`}
    >
      <View
        style={styles.optionMark}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        {provider ? (
          <ThemedProviderMark provider={provider} uniProps={markColor} />
        ) : (
          <ThemedKeyMark size={MARK_SIZE} uniProps={markColor} />
        )}
      </View>
      <View style={styles.optionBody}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.muted}>{hint}</Text>
      </View>
    </PressHighlight>
  );
}

function CliChoice({
  agent,
  onChoose,
}: {
  agent: { id: string; label: string };
  onChoose: (id: string) => void;
}) {
  const { t } = useTranslation();
  const choose = useCallback(() => onChoose(agent.id), [agent.id, onChoose]);
  return (
    <AddOption
      id={`cli-${agent.id}`}
      provider={agent.id}
      title={t("credentialPool.sheet.chooseCli", { agent: agent.label })}
      hint={t("credentialPool.sheet.chooseCliHint", { agent: agent.label })}
      onPress={choose}
    />
  );
}

function ChooseStep({
  onChoose,
  flows,
  onClose,
}: {
  onChoose: (step: Step) => void;
  flows?: PoolAddFlows;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const signIn = useCallback(
    (agent: PoolCliAgent) => {
      if (!flows?.copySignIn) return onChoose(signInStep(agent, flows?.signInCliAgents));
      onClose();
      flows.copySignIn(agent);
    },
    [flows, onChoose, onClose],
  );
  const claude = useCallback(() => signIn("claude"), [signIn]);
  const codex = useCallback(() => signIn("codex"), [signIn]);
  const hint = (agent: PoolCliAgent, code: string) =>
    flows?.copySignIn || flows?.signInCliAgents?.includes(agent)
      ? t("credentialPool.sheet.chooseMethodHint")
      : code;
  // The screen's flows open their own sheet, so this one closes first.
  const key = useCallback(() => {
    if (!flows) return onChoose("key");
    onClose();
    flows.apiKey();
  }, [flows, onChoose, onClose]);
  const cli = useCallback(
    (agent: string) => {
      onClose();
      flows?.cliSignIn(agent);
    },
    [flows, onClose],
  );
  return (
    <View style={styles.options}>
      <AddOption
        id="key"
        title={t("credentialPool.sheet.chooseKey")}
        hint={t("credentialPool.sheet.chooseKeyHint")}
        onPress={key}
      />
      <AddOption
        id="claude"
        provider="claude"
        title={t("credentialPool.sheet.chooseClaude")}
        hint={hint("claude", t("credentialPool.sheet.chooseClaudeHint"))}
        onPress={claude}
      />
      <AddOption
        id="codex"
        provider="codex"
        title={t("credentialPool.sheet.chooseCodex")}
        hint={hint("codex", t("credentialPool.sheet.chooseCodexHint"))}
        onPress={codex}
      />
      {flows?.cliAgents.map((agent) => (
        <CliChoice key={agent.id} agent={agent} onChoose={cli} />
      ))}
    </View>
  );
}

/** Claude or Codex: the agent's own CLI sign-in, or the code from the browser. */
function MethodStep({
  agent,
  onCode,
  onCli,
}: {
  agent: PoolCliAgent;
  onCode: () => void;
  onCli: () => void;
}) {
  const { t } = useTranslation();
  const name = NATIVE_ACCOUNT_LABELS[agent];
  return (
    <View style={styles.options}>
      <AddOption
        id={`${agent}-method-cli`}
        provider={agent}
        title={t("credentialPool.sheet.methodCli", { agent: name })}
        hint={t("credentialPool.sheet.methodCliHint", { agent: name })}
        onPress={onCli}
      />
      <AddOption
        id={`${agent}-method-code`}
        title={t("credentialPool.sheet.methodCode")}
        hint={t(
          agent === "claude"
            ? "credentialPool.sheet.chooseClaudeHint"
            : "credentialPool.sheet.chooseCodexHint",
        )}
        onPress={onCode}
      />
    </View>
  );
}

/**
 * Mounted only while open, so every open starts fresh and closing stops any sign-in poll
 * (the Codex step clears its timer on unmount). Each step is a fresh mount keyed by step.
 */
export function AddAccountSheet({ controller, entries, flows, onClose }: AddAccountSheetProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>("choose");
  const back = useCallback(
    () => setStep((current) => backStep(current, flows?.signInCliAgents)),
    [flows],
  );
  // The CLI flow opens its own sheet, so this one closes first.
  const cli = useCallback(
    (agent: PoolCliAgent) => {
      onClose();
      flows?.cliSignIn(agent);
    },
    [flows, onClose],
  );
  const header = useMemo(
    () => ({
      title: t("credentialPool.sheet.title"),
      ...(step === "choose"
        ? {}
        : { back: { onPress: back, label: t("credentialPool.sheet.back") } }),
    }),
    [back, step, t],
  );
  // Said before the sign-in and still shown after it, so "added" is never read as ready to run.
  const missing =
    step === "claude" || step === "codex"
      ? flows?.missingAgent?.(step === "claude" ? "anthropic" : "openai-codex")
      : undefined;
  let body;
  if (step === "claude") {
    body = <ClaudeLoginStep controller={controller} entries={entries} onDone={onClose} />;
  } else if (step === "codex") {
    body = <CodexLoginStep controller={controller} entries={entries} onDone={onClose} />;
  } else if (step === "claude-method") {
    body = (
      <MethodStep agent="claude" onCode={() => setStep("claude")} onCli={() => cli("claude")} />
    );
  } else if (step === "codex-method") {
    body = <MethodStep agent="codex" onCode={() => setStep("codex")} onCli={() => cli("codex")} />;
  } else if (step === "key") {
    body = <KeyStep controller={controller} entries={entries} onDone={onClose} />;
  } else {
    body = <ChooseStep onChoose={setStep} flows={flows} onClose={onClose} />;
  }
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={460}
      testID="credential-pool-add-sheet"
    >
      {missing ? (
        <Text
          style={[styles.warning, styles.notice]}
          accessibilityRole="alert"
          testID="credential-pool-add-missing-agent"
        >
          {t("credentialPool.missingAgent.beforeSignIn", { agent: missing.name })}
        </Text>
      ) : null}
      {body}
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[3], padding: theme.spacing[3] },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  notice: { paddingHorizontal: theme.spacing[3], paddingTop: theme.spacing[3] },
  options: { gap: theme.spacing[2] },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    minHeight: 60,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  optionHovered: { backgroundColor: theme.colors.surface2 },
  optionPressed: { backgroundColor: theme.colors.surface2 },
  optionMark: {
    width: 40,
    height: 40,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  optionBody: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  optionTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
