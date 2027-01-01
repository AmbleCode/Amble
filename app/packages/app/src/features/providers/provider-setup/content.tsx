import { useCallback, useRef, useState } from "react";
import { Platform, Text, View, useWindowDimensions } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { AgentModelDefinition } from "@getpaseo/protocol/agent-types";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ScrollView } from "@/components/ui/scroll-view";
import type { Theme } from "@/styles/theme";
import { OpenCodeDataNotice } from "@/features/providers/provider-information";
import { InstallStepsView } from "./install-steps-view";
import type { ProviderInstallation } from "./use-installation";

const Spinner = withUnistyles(LoadingSpinner);
const spinnerColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
interface ContentProps {
  state?: ProviderSetupState;
  chooseSignInMethod?: boolean;
  remoteSignIn?: boolean;
  provider?: string;
  providerName?: string;
  officialSetupUrl?: string;
  installation?: ProviderInstallation;
  busy: boolean;
  error: string;
  models: "idle" | "checking" | "checked" | "failed";
  loadedModels: readonly Pick<AgentModelDefinition, "id" | "label">[];
  restart: boolean;
  /** Set while Amble re-checks a provider it just installed; the recovery buttons wait. */
  startup?: "checking" | "waiting";
  client: boolean;
  check: (
    action?: "check" | "login" | "login-browser" | "login-code" | "submit-code",
    authorizationCode?: string,
  ) => Promise<void>;
  restartHost: () => Promise<void>;
  setRestart: (value: boolean) => void;
  onClose: () => void;
  openExternalUrl: (url: string) => Promise<void>;
  setError: (value: string) => void;
}
function isReady({ state, models, loadedModels }: ContentProps) {
  return Boolean(
    state?.installed &&
    state.login === "idle" &&
    state.auth !== "required" &&
    models === "checked" &&
    loadedModels.length > 0,
  );
}
function needsRestart({ state, models, loadedModels }: ContentProps) {
  return Boolean(
    state?.installed &&
    state.auth !== "required" &&
    (models === "failed" || (models === "checked" && !loadedModels.length)),
  );
}
// A third-party catalog provider is registered on the host, so the launcher probe
// reports it installed, but Amble has no reviewed recipe to install its agent. When
// its models cannot be loaded, restarting the host cannot help; the provider still
// needs the user to install it on the host through its official setup route.
function needsOfficialSetup({
  state,
  officialSetupUrl,
  installation,
  models,
  loadedModels,
}: ContentProps) {
  return Boolean(
    !installation?.unavailableInStore &&
    officialSetupUrl &&
    state?.installed &&
    state.auth !== "required" &&
    state.login === "idle" &&
    !installation?.canInstall &&
    !installation?.installing &&
    (models === "failed" || (models === "checked" && !loadedModels.length)),
  );
}
function checkTitle({ state, startup, providerName }: ContentProps) {
  if (!state) return "Checking setup…";
  if (state.login === "running" || state.auth === "required") return "Connect your account";
  if (startup === "waiting") return `Starting ${providerName ?? "the provider"}…`;
  return "Checking your models";
}
function checkMessage(props: ContentProps) {
  const { state, models, loadedModels, startup, providerName } = props;
  if (!state) return "Checking this provider on the host computer.";
  if (state.login === "failed") return "Sign-in didn't finish. Try again.";
  if (props.chooseSignInMethod && offersLogin(state)) return signInPrompt(props);
  if (state.login === "running" || state.auth === "required") return state.instructions;
  if (startup === "waiting")
    return `Waiting for ${providerName ?? "the provider"} to start on the host computer. Amble keeps checking and will continue on its own.`;
  if (models === "failed" || (models === "checked" && !loadedModels.length))
    return "Models aren't available yet. Try again or restart the host.";
  return "Amble will continue once your models are available.";
}
function InstallPrompt({ provider, providerName, installation }: ContentProps) {
  if (installation?.unavailableInStore)
    return (
      <View style={styles.hero}>
        <Text style={styles.title}>{providerName ?? "Provider"} is unavailable</Text>
        <Text style={styles.text}>
          Provider installation is unavailable in the Mac App Store edition.
        </Text>
      </View>
    );
  const includesNpm = provider === "opencode" && installation?.canInstall;
  let description = installation?.canInstall
    ? "Amble can download and install it on the selected host computer, then guide you through sign-in."
    : "Install this provider on its host computer to continue setup.";
  if (includesNpm)
    description =
      "Amble will install Node.js (including npm), check that both run, then use npm to install OpenCode on the selected computer. These tools stay in Amble’s private storage. New Amble terminals can use them; your existing Node.js and npm keep priority.";
  if (installation?.retryAvailable)
    description = `Amble still couldn't find ${providerName ?? "this provider"} on the selected computer. You can try installing it again.`;
  return (
    <View style={styles.hero}>
      <Text style={styles.title}>
        {includesNpm ? "Install npm and OpenCode?" : `Install ${providerName ?? "this provider"}?`}
      </Text>
      <Text style={styles.text}>{description}</Text>
    </View>
  );
}
function OfficialSetupPrompt({ providerName }: ContentProps) {
  const name = providerName ?? "this provider";
  return (
    <View style={styles.hero}>
      <Text style={styles.title}>Install {name}?</Text>
      <Text style={styles.text}>
        {`Amble found ${name} configured on the host but couldn't load its models. Install ${name} on the host computer, then choose Check again.`}
      </Text>
    </View>
  );
}
function offersLogin(state?: ProviderSetupState) {
  return Boolean(
    state?.installed && state.canLogin && state.auth === "required" && state.login !== "running",
  );
}
function offersCode({ state, chooseSignInMethod }: ContentProps) {
  return Boolean(chooseSignInMethod && state?.canLoginWithCode);
}
/** A browser on another computer is only worth offering when there is no code to use. */
function showsBrowserButton(props: ContentProps) {
  return !(props.remoteSignIn && offersCode(props));
}
function signInPrompt(props: ContentProps) {
  if (offersCode(props))
    return props.remoteSignIn ? "A code works from any device." : "Choose how to sign in.";
  return props.remoteSignIn
    ? "The browser opens on the other computer. Finish signing in there."
    : "Sign in to continue.";
}
function canRecheck(props: ContentProps, message: string | false | undefined) {
  return (
    !offersInstall(props) &&
    !props.installation?.installing &&
    !isReady(props) &&
    (props.state?.installed || !props.installation?.canInstall || message)
  );
}
function LoadedModels({ loadedModels }: Pick<ContentProps, "loadedModels">) {
  const { height } = useWindowDimensions();
  const count = loadedModels.length;
  return (
    <View style={styles.loadedModels}>
      <Text style={styles.modelsTitle}>
        {count} {count === 1 ? "model" : "models"} loaded
      </Text>
      <ScrollView
        style={[styles.modelList, { maxHeight: height * 0.4 }]}
        accessibilityRole="list"
        accessibilityLabel="Loaded models"
        testID="provider-setup-models"
      >
        {loadedModels.map((model, index) => (
          <View
            key={model.id}
            role="listitem"
            style={[styles.modelRow, index > 0 && styles.modelRowBorder]}
          >
            <Text selectable style={styles.modelName}>
              {model.label || model.id}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
// A failed or cancelled attempt keeps its step list so finished work stays visible.
function showsInstallFailure({ state, installation }: ContentProps) {
  return Boolean(
    state &&
    !state.installed &&
    !installation?.installing &&
    installation?.canInstall &&
    installation.error &&
    installation.steps?.some(
      (step) => step.state === "failed" || step.state === "cancelled" || step.state === "declined",
    ),
  );
}
function SignInChoices(props: ContentProps) {
  const { state, busy, check, chooseSignInMethod } = props;
  const login = useCallback(
    () => void check(chooseSignInMethod && state?.canLoginWithCode ? "login-browser" : "login"),
    [check, chooseSignInMethod, state?.canLoginWithCode],
  );
  const loginWithCode = useCallback(() => void check("login-code"), [check]);
  return (
    <>
      {showsBrowserButton(props) ? (
        <Button
          variant={chooseSignInMethod ? "default" : "secondary"}
          disabled={busy}
          onPress={login}
        >
          {chooseSignInMethod ? "Sign in with the browser" : "Open browser sign-in on host"}
        </Button>
      ) : null}
      {offersCode(props) ? (
        <Button
          variant={showsBrowserButton(props) ? "secondary" : "default"}
          disabled={busy}
          onPress={loginWithCode}
        >
          Sign in with a code
        </Button>
      ) : null}
    </>
  );
}
function SetupStage(props: ContentProps) {
  const { state, installation, busy } = props;
  const cancel = useCallback(() => void installation?.cancel(), [installation]);
  const retry = useCallback(() => void installation?.install(), [installation]);
  const respond = installation?.respondToConsent;
  const allow = useCallback(() => void respond?.("allow"), [respond]);
  const deny = useCallback(() => void respond?.("deny"), [respond]);
  if (installation?.installing && installation.steps)
    return (
      <InstallStepsView
        steps={installation.steps}
        providerName={props.providerName ?? "the provider"}
        onCancel={installation.activating ? undefined : cancel}
        runtime={installation.runtime}
        consent={installation.consent ? { onAllow: allow, onDeny: deny } : undefined}
      />
    );
  if (showsInstallFailure(props))
    return (
      <InstallStepsView
        steps={installation!.steps!}
        providerName={props.providerName ?? "the provider"}
        failure={installation!.error}
        busy={busy}
        onRetry={retry}
        runtime={installation!.runtime}
        outcome={
          installation!.jobCode === "PROVIDER_INSTALL_NODE_DECLINED"
            ? "declined"
            : installation!.jobCode === "PROVIDER_INSTALL_NODE_CONSENT_EXPIRED"
              ? "expired"
              : undefined
        }
      />
    );
  if (installation?.installing)
    return (
      <View style={styles.hero} accessibilityLiveRegion="polite">
        <Spinner uniProps={spinnerColor} />
        <Text style={styles.title}>{installation.message || "Installing…"}</Text>
        <Text style={styles.text}>Amble will continue setup when it finishes.</Text>
        {!installation.activating ? (
          <Button variant="secondary" onPress={cancel}>
            Cancel installation
          </Button>
        ) : null}
      </View>
    );
  if (state && !state.installed) return <InstallPrompt {...props} />;
  if (needsOfficialSetup(props)) return <OfficialSetupPrompt {...props} />;
  if (isReady(props)) return <LoadedModels loadedModels={props.loadedModels} />;
  return (
    <View style={styles.hero} accessibilityLiveRegion="polite">
      {busy || state?.login === "running" || props.startup === "waiting" ? (
        <Spinner uniProps={spinnerColor} />
      ) : null}
      <Text style={styles.title}>{checkTitle(props)}</Text>
      <Text style={styles.text}>{checkMessage(props)}</Text>
      {offersLogin(state) ? <SignInChoices {...props} /> : null}
    </View>
  );
}
function AuthorizationCodeField({ check, busy }: Pick<ContentProps, "check" | "busy">) {
  const code = useRef("");
  const [valid, setValid] = useState(false);
  const changeCode = useCallback((text: string) => {
    code.current = text.trim();
    setValid(/^[A-Za-z0-9._~%+#=-]{1,2048}$/.test(code.current));
  }, []);
  const submit = useCallback(() => {
    if (!valid || busy) return;
    void check("submit-code", code.current);
    code.current = "";
    setValid(false);
  }, [busy, check, valid]);
  return (
    <View style={styles.codeField}>
      <Field label="Code from Claude">
        <FormTextInput
          accessibilityLabel="Code from Claude"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          editable={!busy}
          onChangeText={changeCode}
        />
      </Field>
      <Button disabled={busy || !valid} onPress={submit}>
        Submit code
      </Button>
    </View>
  );
}

function DeviceChallenge({ state, openExternalUrl, setError, check, busy }: ContentProps) {
  const open = useCallback(() => {
    if (state?.verificationUrl)
      void openExternalUrl(state.verificationUrl).catch(() =>
        setError("Could not open sign-in. (PROVIDER_SETUP_FAILED)"),
      );
  }, [state?.verificationUrl, openExternalUrl, setError]);
  if (state?.login !== "running" || state.auth === "authenticated") return null;
  return (
    <View style={styles.hero}>
      {state.userCode ? (
        <Text selectable style={styles.title} accessibilityLabel="Sign-in code">
          {state.userCode}
        </Text>
      ) : null}
      {state.verificationUrl ? (
        <Button variant="secondary" onPress={open}>
          Open sign-in page
        </Button>
      ) : null}
      {state.acceptsAuthorizationCode ? <AuthorizationCodeField check={check} busy={busy} /> : null}
    </View>
  );
}
function offersInstall({ state, installation }: ContentProps) {
  return Boolean(state && !state.installed && installation?.canInstall);
}
function SetupActions(props: ContentProps) {
  const { installation, busy, client, onClose, check } = props;
  const install = useCallback(() => void installation?.install(), [installation]);
  const recheck = useCallback(() => void check(), [check]);
  if (installation?.installing) return null;
  const installPrompt = offersInstall(props);
  const failedInstall = installPrompt && Boolean(props.error || installation?.error);
  let installLabel = "Install and continue";
  if (failedInstall) installLabel = busy ? "Checking setup…" : "Check again";
  if (!installPrompt && !isReady(props)) return null;
  return (
    <View style={installPrompt ? styles.actions : undefined}>
      {installPrompt ? (
        <Button disabled={busy || !client} onPress={failedInstall ? recheck : install}>
          {installLabel}
        </Button>
      ) : null}
      {isReady(props) ? (
        <Button disabled={busy} onPress={onClose}>
          Done
        </Button>
      ) : null}
    </View>
  );
}
function recoveryState(props: ContentProps) {
  // A missed catalog request is provisional during the bounded startup window.
  if (props.startup) return { message: "", showRecheck: false, showRestart: false };
  const message =
    props.error || (!isReady(props) && !showsInstallFailure(props) && props.installation?.error);
  return {
    message,
    showRecheck: canRecheck(props, message),
    showRestart:
      !props.installation?.installing && needsRestart(props) && !needsOfficialSetup(props),
  };
}
export function ProviderSetupContent(props: ContentProps) {
  const { state, installation, busy, client, check, restart, restartHost, setRestart } = props;
  const refresh = useCallback(() => void check(), [check]);
  const confirmRestart = useCallback(() => setRestart(true), [setRestart]);
  const cancelRestart = useCallback(() => setRestart(false), [setRestart]);
  const { message, showRecheck, showRestart } = recoveryState(props);

  return (
    <View style={styles.content}>
      <SetupStage {...props} />
      <DeviceChallenge {...props} />
      {message ? (
        <Text selectable style={styles.error} accessibilityRole="alert">
          {message}
        </Text>
      ) : null}
      {showRecheck || showRestart ? (
        <View style={styles.recoveryActions}>
          {showRecheck ? (
            <Button
              variant={
                state && !state.installed && installation?.canInstall ? "default" : "secondary"
              }
              disabled={busy || !client}
              onPress={refresh}
              style={styles.recoveryAction}
              textStyle={styles.recoveryActionText}
            >
              {busy ? "Checking setup…" : "Check again"}
            </Button>
          ) : null}
          {showRestart ? (
            <Button
              variant="secondary"
              onPress={confirmRestart}
              style={styles.recoveryAction}
              textStyle={styles.recoveryActionText}
            >
              Restart host to reload models
            </Button>
          ) : null}
        </View>
      ) : null}
      {restart ? (
        <View style={styles.hero}>
          <Text style={styles.text}>
            This restarts the host. Connected devices briefly disconnect and active work may be
            interrupted.
          </Text>
          <View style={styles.actions}>
            <Button disabled={busy} onPress={restartHost}>
              Restart now
            </Button>
            <Button variant="secondary" onPress={cancelRestart}>
              Keep running
            </Button>
          </View>
        </View>
      ) : null}
      {props.provider === "opencode" ? <OpenCodeDataNotice /> : null}
      <SetupActions {...props} />
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  content: { padding: theme.spacing[6], gap: theme.spacing[4] },
  loadedModels: { gap: theme.spacing[3], minWidth: 0 },
  modelsTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  modelList: {
    flexGrow: 0,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  modelRow: { padding: theme.spacing[3] },
  modelRowBorder: { borderTopWidth: theme.borderWidth[1], borderTopColor: theme.colors.border },
  modelName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    ...(Platform.OS === "web" ? { overflowWrap: "anywhere" as const } : {}),
  },
  hero: { alignItems: "center", gap: theme.spacing[4] },
  codeField: { alignSelf: "stretch", gap: theme.spacing[4] },
  actions: { flexDirection: "row", justifyContent: "center", gap: theme.spacing[2] },
  recoveryActions: { flexDirection: "row", gap: theme.spacing[2] },
  recoveryAction: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  recoveryActionText: { flexShrink: 1, textAlign: "center" },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  text: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    textAlign: "center",
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    ...(Platform.OS === "web" ? { overflowWrap: "anywhere" as const } : {}),
  },
}));
