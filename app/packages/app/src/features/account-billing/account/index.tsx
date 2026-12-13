import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Eye, EyeOff, UserRound } from "lucide-react-native";
import { EditingTextInput, type EditingTextInputHandle } from "@/components/ui/text-input";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
import { openExternalUrl } from "@/utils/open-external-url";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { isDev, isWeb } from "@/constants/platform";
import { type AccountBridge, type AccountRequest, type AccountStatus } from "@/desktop/host";
import { appleIcon, githubIcon, googleIcon, emailIcon } from "./provider-icons";
import { getAccountBridge, supportsAccountProviders, supportsAppleSignIn } from "./runtime";
import { AppleSignInButton } from "./apple-button";
import { AccountDiscoverySection, type AccountPairingContinuation } from "./discovery";
import { AccountReference } from "./account-reference-view";
import { useAccountHostPairingSelection } from "./host-pairing-selection";
import { pairAccountHostOffer, type HostDirectoryOffer } from "./pair-account-host";
import type { AccountSignInBridge } from "./sign-in";
export { pairAccountHostOffer } from "./pair-account-host";
export type { HostDirectoryOffer } from "./pair-account-host";
export { AccountComputerPickerHeader, AccountComputerTile } from "./computer-picker";
export { reconcileDiscoveredHosts } from "./discovery-model";
export { describePairingFailure } from "./pair-failure";
export type { AccountSignInBridge } from "./sign-in";
export { subscribeAccountSession } from "./session-events";
export { resolveAccountHostRepairOffer, type AccountHostRepairOffer } from "./host-repair";
export type { AccountSessionReason } from "./session-events";
export { AccountDeletionSection } from "./deletion";
export {
  getAccountBridge,
  getAccountAccessToken,
  accountServiceConfiguration,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "./runtime";
import { awaitsSignOut, SignOutWaitingNotice } from "./sign-out-waiting-notice";
// Shared by the Linking listener and the `/account/callback` route; lives in the
// platform-neutral redirect helper so the route can import it on every platform.
export { submitOAuthCallback } from "./oauth-redirect";

type SignInAction =
  | AccountRequest
  | { action: "signInWithPassword"; email: string; password: string };

/** Surface the bounded diagnostic code so a failure is identifiable on-device.
 * Main-process codes arrive wrapped in Electron's IPC sentence, so the first
 * ACCOUNT_ code in the message is read instead of the whole message. Backend
 * detail is never surfaced. */
function boundedAccountError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const code = /\bACCOUNT_[A-Z0-9_]{2,56}\b/.exec(message)?.[0];
  return code ?? "ACCOUNT_REQUEST_FAILED";
}

/** Distinct, actionable copy for the password failure modes. The code suffix keeps
 * the diagnostic trail the account notices already carried. */
const accountFailureMessages: Record<string, string> = {
  ACCOUNT_EMAIL_INVALID: "Enter a valid email address.",
  ACCOUNT_PASSWORD_INVALID: "Enter a password up to 1024 characters.",
  ACCOUNT_PASSWORD_INCORRECT:
    "That email and password did not match. Check the password and try again.",
  ACCOUNT_EMAIL_UNCONFIRMED:
    "This email is not confirmed yet. Use “Email me a sign-in code” to confirm it.",
  ACCOUNT_PASSWORD_NOT_SET:
    "This account has no password yet. Use “Email me a sign-in code” instead.",
  ACCOUNT_RATE_LIMITED: "Too many attempts. Wait a minute and try again.",
  ACCOUNT_NETWORK_UNAVAILABLE: "Could not reach Amble. Check your connection and try again.",
  ACCOUNT_PROVIDER_UNAVAILABLE: "This sign-in method is not available in this build.",
  ACCOUNT_OAUTH_SETUP_FAILED: "Provider sign-in is not configured correctly in this build.",
};

function accountFailureNotice(code: string | null): string {
  const message = code ? accountFailureMessages[code] : undefined;
  const text = message ?? "The account request did not finish. Try again.";
  return code ? `${text} (${code})` : text;
}

function useAccount(bridge?: AccountSignInBridge) {
  const [snapshot, setSnapshot] = useState<{ bridge: typeof bridge; status: AccountStatus | null }>(
    {
      bridge,
      status: null,
    },
  );
  // A replacement owner must not render the previous bridge's identity before effects run.
  const status = snapshot.bridge === bridge ? snapshot.status : null;
  const comparisonEpoch = useRef(0);
  const [comparisonVersion, setComparisonVersion] = useState(0);
  const retireComparison = useCallback(() => {
    comparisonEpoch.current++;
    // Carry retirement into the rendered key even if busy=true/false are batched.
    setComparisonVersion(comparisonEpoch.current);
  }, []);
  const currentSubject = useRef<string | null>(null);
  const setStatus = useCallback(
    (next: AccountStatus | null) => {
      const subject = next?.phase === "connected" ? next.userId : null;
      if (subject !== currentSubject.current) retireComparison();
      currentSubject.current = subject;
      setSnapshot({ bridge, status: next });
    },
    [bridge, retireComparison],
  );
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [provider, setProvider] = useState<"github" | "google" | "apple" | null>(null);
  const emailInput = useRef<EditingTextInputHandle>(null);
  const codeInput = useRef<EditingTextInputHandle>(null);
  const passwordInput = useRef<EditingTextInputHandle>(null);
  const clearPassword = useCallback(() => {
    setPassword("");
    passwordInput.current?.reset();
  }, []);
  const generation = useRef(0);
  const inFlight = useRef(false);
  useEffect(() => {
    const current = ++generation.current;
    setStatus(null);
    setError(false);
    setErrorCode(null);
    setEmail("");
    emailInput.current?.reset();
    setCode("");
    codeInput.current?.reset();
    clearPassword();
    setProvider(null);
    inFlight.current = false;
    setBusy(false);
    let reading = false;
    const read = async () => {
      if (!bridge || reading || inFlight.current) return;
      reading = true;
      try {
        const next = await bridge.request({ action: "status" });
        if (generation.current === current && !inFlight.current) {
          setStatus(next);
          if (next.phase === "connected") clearPassword();
        }
      } catch {
        // A failed background status poll must not flip the screen to an error;
        // only an explicit sign-in action reports a failure to the user.
      } finally {
        reading = false;
      }
    };
    void read();
    const timer = setInterval(() => void read(), 5000);
    const invalidate = () => {
      generation.current++;
      comparisonEpoch.current++;
    };
    return () => {
      invalidate();
      clearInterval(timer);
    };
  }, [bridge, clearPassword, setStatus]);
  const readComparisonStatus = useCallback(async () => {
    if (!bridge || inFlight.current) return null;
    const current = generation.current;
    const epoch = comparisonEpoch.current;
    const subject = currentSubject.current;
    const next = await bridge.request({ action: "status" });
    if (generation.current !== current || comparisonEpoch.current !== epoch || inFlight.current)
      return null;
    setStatus(next);
    // A freshly discovered switch updates the normal Account view, but requires
    // another explicit Compare action on that account rather than revealing it.
    return next.phase === "connected" && next.userId === subject ? next : null;
  }, [bridge, setStatus]);
  const run = useCallback(
    async (input: SignInAction) => {
      if (!bridge || inFlight.current) return;
      const current = generation.current;
      retireComparison();
      inFlight.current = true;
      setBusy(true);
      setError(false);
      setErrorCode(null);
      if (input.action === "signInWithProvider") setProvider(input.value);
      try {
        let next: AccountStatus;
        if (input.action === "signInWithPassword") {
          if (!bridge.signInWithPassword) throw new Error("ACCOUNT_PROVIDER_UNAVAILABLE");
          next = await bridge.signInWithPassword({ email: input.email, password: input.password });
        } else next = await bridge.request(input);
        if (generation.current !== current) return;
        setStatus(next);
        setCode("");
        codeInput.current?.reset();
        if (next.phase === "connected" || input.action === "signOut") {
          setEmail("");
          emailInput.current?.reset();
        }
      } catch (cause) {
        if (generation.current === current) {
          setErrorCode(boundedAccountError(cause));
          setError(true);
        }
      } finally {
        if (generation.current === current) {
          clearPassword();
          inFlight.current = false;
          setBusy(false);
          setProvider(null);
        }
      }
    },
    [bridge, clearPassword, setStatus, retireComparison],
  );
  const cancel = useCallback(async () => {
    const current = generation.current;
    retireComparison();
    try {
      const next = await bridge?.request({ action: "cancelSignIn" });
      if (next && generation.current === current) setStatus(next);
    } catch (cause) {
      if (generation.current === current) {
        setErrorCode(boundedAccountError(cause));
        setError(true);
      }
    }
  }, [bridge, setStatus, retireComparison]);
  return {
    status,
    readComparisonStatus,
    comparisonVersion,
    email,
    setEmail,
    code,
    setCode,
    password,
    setPassword,
    passwordInput,
    clearPassword,
    supportsPassword: typeof bridge?.signInWithPassword === "function",
    busy,
    error,
    errorCode,
    provider,
    run,
    cancel,
    emailInput,
    codeInput,
  };
}

function accountAvailable(bridge: AccountBridge | undefined, status: AccountStatus | null) {
  return Boolean(bridge && status && status.phase !== "unconfigured");
}
/** Explicit owner signal for a platform with no account bridge, so a consumer never waits
 * forever on a null status. It is not fabricated account data: `unavailable` is the real phase. */
const ACCOUNT_UNAVAILABLE_STATUS: AccountStatus = {
  phase: "unavailable",
  userId: null,
  email: null,
  code: null,
  message: "Account sign-in is not available on this platform yet.",
};
function connectedAccountIdentity(status: AccountStatus | null) {
  return status?.phase === "connected" ? status.userId : null;
}

export function AccountSection({
  bridge = getAccountBridge(),
  onStatusChange,
  embedded = false,
  heading = true,
  renderIdentityDetail,
  selectedHostIds,
  onToggleHost,
  onSelectedOffersChange,
  onSelectedSavedHostIdsChange,
  pairingContinuation,
}: {
  bridge?: AccountSignInBridge;
  onStatusChange?(status: AccountStatus | null): void;
  /** Render on the host screen's own background and copy instead of the Settings
   * section and card. Onboarding supplies the heading and the purpose line. */
  embedded?: boolean;
  /** Render the "Account" section heading. Off when the page chrome already
   * names the Account destination, so it is not named twice. */
  heading?: boolean;
  /** Account-owned metadata composed by Settings, only while signed in. */
  renderIdentityDetail?(status: AccountStatus): ReactNode;
  /** Selected computers, for a host screen that lets the user pick winners. */
  selectedHostIds?: ReadonlySet<string>;
  onToggleHost?(serverId: string): void;
  /** Current account-selected offers for onboarding's explicit Continue action. */
  onSelectedOffersChange?(offers: HostDirectoryOffer[]): void;
  onSelectedSavedHostIdsChange?(ids: string[]): void;
  /** Complete a host screen through the existing Pair action, or Continue without pairing. */
  pairingContinuation?: AccountPairingContinuation;
} = {}) {
  const account = useAccount(bridge);
  const { status } = account;
  // A platform without an account bridge reports an explicit unavailable phase instead of
  // leaving the consumer on a null/unknown status forever.
  const reportedStatus = bridge ? status : ACCOUNT_UNAVAILABLE_STATUS;
  useEffect(() => {
    onStatusChange?.(reportedStatus);
  }, [onStatusChange, reportedStatus]);
  // Admission is owned by the app-wide `AccountHostWatch`, which pairs exactly the
  // computers this account selected here. Settings only records the selection; it
  // never enrolls on its own, so the same rule holds whether or not this screen is
  // open. Onboarding passes its own selection for its connect step.
  const accountUserId = connectedAccountIdentity(status);
  const accountPairing = useAccountHostPairingSelection(accountUserId);
  const pairingSelection = selectedHostIds ?? accountPairing.selected;
  const togglePairing = onToggleHost ?? accountPairing.toggle;
  // Only the Settings card owns the explicit Pair action; onboarding supplies its
  // own selection for its connect step and pairs through that flow.
  const ownsPairing = !selectedHostIds && !onToggleHost;
  const pairHosts = useCallback(async (offers: HostDirectoryOffer[]) => {
    // Try every selected computer, then surface the first refusal to the caller so
    // the card can show its bounded code. The app-wide watch keeps retrying anyway.
    let failure: unknown;
    for (const offer of offers) {
      try {
        await pairAccountHostOffer(offer);
      } catch (cause) {
        failure ??= cause;
      }
    }
    if (failure) throw failure;
  }, []);
  const body = (
    <View style={embedded ? styles.embedded : styles.card} testID="account-settings">
      <AccountSignInControls
        account={account}
        bridge={bridge}
        embedded={embedded}
        renderIdentityDetail={renderIdentityDetail}
      />
      {accountUserId && !embedded ? (
        <AccountVerificationLink key={accountUserId} bridge={bridge} />
      ) : null}
      <AccountDiscoverySection
        bridge={bridge}
        accountIdentity={accountUserId}
        onPair={ownsPairing ? pairHosts : undefined}
        pairingContinuation={pairingContinuation}
        selectedHostIds={pairingSelection}
        onToggleHost={togglePairing}
        onSelectedOffersChange={onSelectedOffersChange}
        onSelectedSavedHostIdsChange={onSelectedSavedHostIdsChange}
      />
    </View>
  );
  if (embedded) return body;
  if (!heading) return <View style={settingsStyles.section}>{body}</View>;
  return <SettingsSection title="Account">{body}</SettingsSection>;
}

/** Sign-in only (email, Google, GitHub, Apple), for a modal that lists computers itself. */
export function AccountSignInPanel({
  bridge = getAccountBridge(),
}: {
  bridge?: AccountSignInBridge;
}) {
  const account = useAccount(bridge);
  if (account.status?.phase === "connected") return null;
  return (
    <View style={styles.embedded} testID="account-signin-panel">
      <AccountSignInControls account={account} bridge={bridge} embedded />
    </View>
  );
}

const providerSignInInstructions = {
  github: "Complete sign-in in your browser, then return to Amble.",
  google: "Complete sign-in with Google.",
  apple: "Complete sign-in with Apple, then return to Amble.",
};

function AccountVerificationLink({ bridge }: { bridge?: AccountSignInBridge }) {
  const visible = usePanelVisible();
  const active = useRetainedPanelActive();
  const [required, setRequired] = useState(false);
  const [error, setError] = useState(false);
  const [opened, setOpened] = useState(false);
  const opening = useRef(false);
  const lifetime = useRef(0);
  useEffect(() => {
    const current = ++lifetime.current;
    setRequired(false);
    if (!visible || !active || !bridge?.verificationRequired) return;
    let reading = false;
    const read = async () => {
      if (reading || (typeof document !== "undefined" && document.visibilityState === "hidden"))
        return;
      reading = true;
      try {
        const next = await bridge.verificationRequired!();
        if (lifetime.current === current) setRequired(next === true);
      } catch {
        // Unknown/unavailable status is not evidence of suspected bot activity.
        if (lifetime.current === current) setRequired(false);
      } finally {
        reading = false;
      }
    };
    void read();
    const timer = setInterval(() => void read(), 5000);
    const wake = () => void read();
    if (isWeb) window.addEventListener("focus", wake);
    return () => {
      lifetime.current = current + 1;
      clearInterval(timer);
      if (isWeb) window.removeEventListener("focus", wake);
    };
  }, [bridge, visible, active]);
  const open = useCallback(() => {
    if (opening.current) return;
    opening.current = true;
    const current = lifetime.current;
    setError(false);
    setOpened(false);
    void openExternalUrl("https://www.amblecode.com/account/verify")
      .then(() => {
        if (lifetime.current === current) setOpened(true);
        return undefined;
      })
      .catch(() => {
        if (lifetime.current === current) setError(true);
      })
      .finally(() => {
        opening.current = false;
      });
  }, []);
  if (!required) return null;
  return (
    <View style={styles.embedded}>
      <Button variant="outline" onPress={open}>
        Verify account
      </Button>
      <Text style={styles.description} accessibilityLiveRegion="polite">
        {opened
          ? "Complete verification in your browser, then return to Amble."
          : "An account security check is required. Verify your account to continue using hosted voice."}
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={styles.description}>
          Open amblecode.com/account/verify in your browser, then retry your recording.{" "}
          (ACCOUNT_VERIFICATION_OPEN_FAILED)
        </Text>
      ) : null}
    </View>
  );
}

function AccountSignInControls({
  account,
  bridge,
  embedded,
  renderIdentityDetail,
}: {
  account: ReturnType<typeof useAccount>;
  bridge?: AccountSignInBridge;
  embedded: boolean;
  renderIdentityDetail?(status: AccountStatus): ReactNode;
}) {
  const { status, busy, error, errorCode, provider, run, cancel } = account;
  const signOut = useCallback(() => void run({ action: "signOut" }), [run]);
  const connected = status?.phase === "connected";
  const available = accountAvailable(bridge, status);
  const signInDisabled = !available || busy || status?.phase === "signing-in";
  return (
    <>
      {!connected && !embedded ? (
        <>
          <Text style={styles.title}>Your Amble account</Text>
          <Text style={styles.description}>
            Sign-in is optional. You can keep using local projects and paired devices without an
            account.
          </Text>
        </>
      ) : null}
      <AccountNotices
        bridge={bridge}
        status={status}
        error={error}
        code={errorCode}
        embedded={embedded}
      />
      {!connected && available && !provider ? <EmailSignIn account={account} /> : null}
      {/* AccountNotices owns the unavailable state; disabled provider cards add clutter. */}
      {!connected && available ? <AccountProviders disabled={signInDisabled} run={run} /> : null}
      {provider ? (
        <>
          <Text style={styles.description}>{providerSignInInstructions[provider]}</Text>
          <Button variant="ghost" onPress={cancel}>
            Cancel sign-in
          </Button>
        </>
      ) : null}
      {connected ? (
        <>
          <AccountIdentity status={status} detail={renderIdentityDetail?.(status)} />
          {isDev ? (
            <AccountReference
              status={status}
              busy={busy}
              epoch={account.comparisonVersion}
              readStatus={account.readComparisonStatus}
            />
          ) : null}
          <Button variant="outline" disabled={busy} onPress={signOut}>
            Sign out
          </Button>
        </>
      ) : null}
    </>
  );
}

const providerIcons = {
  apple: appleIcon,
  google: googleIcon,
  github: githubIcon,
  email: emailIcon,
};
const providerLogoColors = (theme: Theme) => ({ color: theme.colors.foreground });
const mutedIconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const accountInputColors = (theme: Theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
});
const AccountTextInput = withUnistyles(EditingTextInput);
const ThemedEye = withUnistyles(Eye);
const ThemedEyeOff = withUnistyles(EyeOff);
const ThemedUserRound = withUnistyles(UserRound);
const AccountProviderLogo = withUnistyles(function AccountProviderLogo({
  provider,
  color,
}: {
  provider: NonNullable<AccountStatus["provider"]>;
  color: string;
}) {
  return providerIcons[provider](color);
});

function AccountIdentity({ status, detail }: { status: AccountStatus; detail?: ReactNode }) {
  const provider = status.provider;
  const signedInLabel = provider ? `Signed in with ${providerNames[provider]}` : "Signed in";
  return (
    <View style={styles.identity} testID="account-identity">
      <View style={styles.avatar} accessibilityRole="image" accessibilityLabel={signedInLabel}>
        {provider ? (
          <AccountProviderLogo provider={provider} uniProps={providerLogoColors} />
        ) : (
          <ThemedUserRound size={20} uniProps={providerLogoColors} />
        )}
      </View>
      <View style={styles.identityDetails}>
        <View style={styles.identityLabel}>
          <Text style={styles.provider} accessibilityLiveRegion="polite">
            {signedInLabel}
          </Text>
          {status.email ? (
            <Text style={styles.description} selectable testID="account-identity-email">
              {status.email}
            </Text>
          ) : null}
        </View>
        {detail}
      </View>
    </View>
  );
}

function AccountProviders({
  disabled,
  run,
}: {
  disabled: boolean;
  run: ReturnType<typeof useAccount>["run"];
}) {
  const github = useCallback(
    () => void run({ action: "signInWithProvider", value: "github" }),
    [run],
  );
  const google = useCallback(
    () => void run({ action: "signInWithProvider", value: "google" }),
    [run],
  );
  const apple = useCallback(
    () => void run({ action: "signInWithProvider", value: "apple" }),
    [run],
  );
  return (
    <>
      <Text style={[styles.title, styles.centerText]}>Or continue with</Text>
      <Button
        variant="outline"
        leftIcon={githubIcon}
        disabled={disabled || !supportsAccountProviders}
        onPress={github}
      >
        Continue with GitHub
      </Button>
      <Button
        variant="outline"
        leftIcon={googleIcon}
        disabled={disabled || !supportsAccountProviders}
        onPress={google}
      >
        Continue with Google
      </Button>
      <AppleSignInButton disabled={disabled || !supportsAppleSignIn} onPress={apple} />
    </>
  );
}

/** Set by the desktop app when account devices may still be paired with this computer. */
function accountWarning(status: AccountStatus | null): string | null {
  const value = (status as { warning?: unknown } | null)?.warning;
  return typeof value === "string" ? value : null;
}

function AccountNotices({
  bridge,
  status,
  error,
  code,
  embedded,
}: {
  bridge?: AccountBridge;
  status: AccountStatus | null;
  error: boolean;
  code?: string | null;
  embedded?: boolean;
}) {
  const noticeStyle = [styles.description, embedded && styles.centerText];
  const warning = accountWarning(status);
  // The signed-out prompt only matters where the host screen does not already say
  // why an account is useful. Onboarding's account step owns that copy.
  return (
    <>
      {!bridge ? (
        <Text style={noticeStyle}>Account sign-in is not available on this platform yet.</Text>
      ) : null}
      {status &&
      status.phase !== "connected" &&
      !(embedded && status.code === "ACCOUNT_AUTH_REQUIRED") ? (
        <Text style={noticeStyle} accessibilityLiveRegion="polite">
          {status.message}
        </Text>
      ) : null}
      {warning ? (
        <Text style={noticeStyle} accessibilityRole="alert">
          {warning}
        </Text>
      ) : null}
      {awaitsSignOut(status) ? <SignOutWaitingNotice style={noticeStyle} /> : null}
      {bridge && !status && !error ? <Text style={noticeStyle}>Loading account…</Text> : null}
      {error ? (
        <Text style={noticeStyle} accessibilityRole="alert">
          {accountFailureNotice(code ?? null)}
        </Text>
      ) : null}
    </>
  );
}

function EmailSignIn({ account }: { account: ReturnType<typeof useAccount> }) {
  const { email, setEmail, code, setCode, status, busy, run, emailInput, codeInput } = account;
  const { password, setPassword, passwordInput, clearPassword, supportsPassword } = account;
  const [passwordSelected, setPasswordSelected] = useState(false);
  const [passwordRevealed, setPasswordRevealed] = useState(false);
  const usePassword = supportsPassword && passwordSelected;
  const signingIn = status?.phase === "signing-in";
  const signOut = useCallback(() => void run({ action: "signOut" }), [run]);
  const verifyEmail = useCallback(
    () => void run({ action: "verifyEmail", value: code }),
    [run, code],
  );
  const startEmail = useCallback(
    () => void run({ action: "startEmail", value: email.trim() }),
    [run, email],
  );
  const signInWithPassword = useCallback(
    () => void run({ action: "signInWithPassword", email: email.trim(), password }),
    [run, email, password],
  );
  const switchMethod = useCallback(() => {
    clearPassword();
    setPasswordRevealed(false);
    setPasswordSelected((selected) => !selected);
  }, [clearPassword]);
  const togglePasswordReveal = useCallback(() => setPasswordRevealed((value) => !value), []);
  return (
    <>
      <Text style={[styles.title, styles.centerText]}>Sign in with email</Text>
      <AccountTextInput
        accessibilityLabel="Account email"
        testID="account-email"
        ref={emailInput}
        initialValue={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        editable={!busy && !signingIn}
        style={styles.input}
        placeholder="Email address"
        uniProps={accountInputColors}
      />
      {usePassword ? (
        <>
          <View style={styles.passwordField}>
            <AccountTextInput
              accessibilityLabel="Account password"
              testID="account-password"
              ref={passwordInput}
              initialValue={password}
              onChangeText={setPassword}
              secureTextEntry={!passwordRevealed}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              autoComplete="current-password"
              maxLength={1024}
              editable={!busy}
              style={styles.passwordInput}
              placeholder="Password or access code"
              uniProps={accountInputColors}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={passwordRevealed ? "Hide password" : "Show password"}
              testID="account-password-reveal"
              disabled={busy}
              onPress={togglePasswordReveal}
              style={styles.passwordReveal}
            >
              {passwordRevealed ? (
                <ThemedEyeOff size={16} uniProps={mutedIconColor} />
              ) : (
                <ThemedEye size={16} uniProps={mutedIconColor} />
              )}
            </Pressable>
          </View>
          <Button
            disabled={busy || !password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}
            onPress={signInWithPassword}
          >
            Sign in with password
          </Button>
          {busy ? (
            <Button variant="ghost" onPress={account.cancel}>
              Cancel sign-in
            </Button>
          ) : null}
        </>
      ) : null}
      {!usePassword && signingIn ? (
        <>
          <Text style={styles.description}>Enter the verification code from your email.</Text>
          <EditingTextInput
            accessibilityLabel="Email verification code"
            testID="account-code"
            ref={codeInput}
            initialValue={code}
            onChangeText={setCode}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={1024}
            editable={!busy}
            style={styles.input}
          />
          <Button disabled={busy || !code} onPress={verifyEmail}>
            Sign in
          </Button>
          <Button variant="ghost" disabled={busy} onPress={signOut}>
            Use another email
          </Button>
        </>
      ) : null}
      {!usePassword && !signingIn ? (
        <Button
          leftIcon={emailIcon}
          disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}
          onPress={startEmail}
        >
          Email me a sign-in code
        </Button>
      ) : null}
      {supportsPassword && !busy && !signingIn ? (
        <Button variant="ghost" onPress={switchMethod}>
          {usePassword ? "Use an email code instead" : "Use a password instead"}
        </Button>
      ) : null}
    </>
  );
}

const providerNames = { apple: "Apple", google: "Google", github: "GitHub", email: "email" };

const styles = StyleSheet.create((theme) => ({
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  avatar: {
    minWidth: theme.spacing[12],
    minHeight: theme.spacing[12],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface3,
    alignItems: "center",
    justifyContent: "center",
  },
  identityDetails: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  identityLabel: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  provider: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  card: {
    padding: theme.spacing[4],
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  embedded: { gap: theme.spacing[3] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  centerText: { textAlign: "center" },
  description: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  input: {
    padding: theme.spacing[3],
    color: theme.colors.foreground,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  passwordField: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: theme.spacing[3],
    color: theme.colors.foreground,
  },
  passwordReveal: {
    padding: theme.spacing[1],
  },
}));
