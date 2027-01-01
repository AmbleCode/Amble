import { ProviderSetupContent } from "./content";
import { useProviderInstallation } from "./use-installation";
import { InstallationHelp } from "./installation-help";
import { useModelRetry } from "./use-model-retry";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import {
  isNativeAccountProvider,
  NATIVE_ACCOUNT_LABELS,
} from "@getpaseo/protocol/native-cli-accounts";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { restartHostAndWait } from "@/runtime/host-lifecycle";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { ACP_PROVIDER_CATALOG } from "@/data/acp-provider-catalog";
import { openExternalUrl } from "@/utils/open-external-url";
import { useTranslation } from "react-i18next";

export { LocalModelHelp, useLocalModels } from "./local-model-guide";
export { guidedModelSelectionReady } from "./guided-model";

const setupSnapPoints = ["75%"];

/** Opening this chooser never installs software, enables a provider or starts sign-in. */
export function ConnectAiSheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const header = useMemo(() => ({ title: t("Connect AI") }), [t]);
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      snapPoints={setupSnapPoints}
      testID="guided-connect-ai-sheet"
    >
      {children}
    </AdaptiveModalSheet>
  );
}

// Only a short `[A-Z0-9_]` failure code is ever shown. Raw RPC/CLI output,
// paths and account details stay out of the UI; existing tests pin that.
/** Sign-in starts on open, unless there is something to choose or to read first. */
function startsSignInItself(
  state: ProviderSetupState,
  chooseSignInMethod?: boolean,
  remoteSignIn?: boolean,
): boolean {
  if (chooseSignInMethod && (state.canLoginWithCode || remoteSignIn)) return false;
  return state.auth === "required" && state.canLogin && state.login === "idle";
}

function setupFailureCause(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z][A-Z0-9_]{1,63}$/.test(code)) return ` Cause: ${code}.`;
  }
  return "";
}

interface ProviderSetupSheetProps {
  chooseSignInMethod?: boolean;
  remoteSignIn?: boolean;
  serverId: string;
  provider: string;
  /** Known tool identity when a newly saved connection is not in the snapshot yet. */
  installationProvider?: string;
  onClose: () => void;
  onReady?: () => Promise<void>;
  /** The connection owner may activate an authenticated inactive profile before catalog loading. */
  onAuthenticated?: () => Promise<void>;
}

export function ProviderSetupSheet(props: ProviderSetupSheetProps) {
  return (
    <ProviderSetupSession
      key={`${props.serverId}/${props.provider}/${props.installationProvider ?? ""}`}
      {...props}
    />
  );
}

function providerInstallationTarget(
  provider: string,
  knownProvider: string | undefined,
  entry: ProviderSnapshotEntry | undefined,
) {
  const id =
    knownProvider ??
    entry?.cliAccountSource ??
    directKeySource(entry?.directKeySource ?? "")?.agent ??
    provider;
  const label =
    id !== provider && isNativeAccountProvider(id)
      ? NATIVE_ACCOUNT_LABELS[id]
      : (entry?.label ?? provider);
  return { id, label };
}

function ProviderSetupSession({
  serverId,
  provider,
  installationProvider: knownInstallationProvider,
  onClose,
  onReady,
  onAuthenticated,
  chooseSignInMethod,
  remoteSignIn,
}: ProviderSetupSheetProps) {
  const client = useHostRuntimeClient(serverId);
  const { refresh, entries } = useProvidersSnapshot(serverId);
  const [state, setState] = useState<ProviderSetupState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [models, setModels] = useState<"idle" | "checking" | "checked" | "failed">("idle");
  const [restart, setRestart] = useState(false);
  const active = useRef(true);
  const epoch = useRef(0);
  const pending = useRef(false);
  const installationCheckPending = useRef(false);
  const restartController = useRef<AbortController | null>(null);
  const startedLogin = useRef(false);
  const loginDeadline = useRef<number | null>(null);
  const entry = entries?.find((candidate) => candidate.provider === provider);
  // Install the shared tool, while authentication, activation and model refresh
  // continue to address this exact saved connection. Never infer it from a name.
  const { id: installationProvider, label: installationLabel } = providerInstallationTarget(
    provider,
    knownInstallationProvider,
    entry,
  );
  const loadedModels = entry?.status === "ready" ? (entry.models ?? []) : [];
  const count = loadedModels.length;
  const ready = Boolean(
    state?.installed &&
    state.login === "idle" &&
    state.auth !== "required" &&
    models === "checked" &&
    count,
  );

  const refreshReadyModels = useCallback(
    async (result: ProviderSetupState, isCurrent: () => boolean) => {
      setModels("checking");
      try {
        if (result.auth === "authenticated" && onAuthenticated) {
          await onAuthenticated();
          if (!isCurrent()) return;
        }
        await refresh([provider]);
        if (isCurrent()) setModels("checked");
      } catch (failure) {
        if (isCurrent()) {
          setModels("failed");
          setError(
            `Setup could not be checked. The provider responded but its models could not be refreshed. Try Check again, or restart the host to reload models.${setupFailureCause(failure)} (PROVIDER_SETUP_FAILED)`,
          );
        }
      }
    },
    [onAuthenticated, refresh, provider],
  );
  const check = useCallback(
    async (
      action: "check" | "login" | "login-browser" | "login-code" | "submit-code" = "check",
      authorizationCode?: string,
    ) => {
      if (!client || pending.current) return;
      const currentEpoch = epoch.current;
      const isCurrent = () => active.current && currentEpoch === epoch.current;
      pending.current = true;
      setBusy(true);
      setModels("idle");
      setError("");
      try {
        let result =
          action === "submit-code"
            ? await client.setupProvider(provider, action, authorizationCode)
            : await client.setupProvider(provider, action);
        if (!isCurrent()) return;
        if (!startedLogin.current && startsSignInItself(result, chooseSignInMethod, remoteSignIn)) {
          startedLogin.current = true;
          result = await client.setupProvider(provider, "login");
          if (!isCurrent()) return;
        }
        setState(result);
        if (result.installed && result.login === "idle" && result.auth !== "required") {
          await refreshReadyModels(result, isCurrent);
        }
        if (isCurrent()) return result;
      } catch (failure) {
        if (isCurrent()) {
          setModels((current) => (current === "checking" ? "failed" : "idle"));
          setError(
            `Setup could not be checked. Make sure the host is connected and up to date, then choose Check again.${setupFailureCause(
              failure,
            )} (PROVIDER_SETUP_FAILED)`,
          );
        }
      } finally {
        pending.current = false;
        if (isCurrent()) {
          setBusy(false);
          if (installationCheckPending.current) {
            installationCheckPending.current = false;
            void checkRef.current();
          }
        }
      }
    },
    [chooseSignInMethod, client, provider, refreshReadyModels, remoteSignIn],
  );
  const checkRef = useRef(check);
  checkRef.current = check;
  const { startup, start: startModelRetry } = useModelRetry({
    state,
    busy,
    error,
    models,
    count,
    ready,
    entry,
    clientAvailable: !!client,
    checkRef,
  });
  const checkAfterInstallation = useCallback(async () => {
    if (!active.current) return;
    if (installationProvider === "opencode") {
      startModelRetry();
    }
    // Completion can arrive while an older availability/catalog check is still
    // running. Retain one fresh check instead of consuming completion as a no-op.
    if (pending.current) {
      installationCheckPending.current = true;
      return;
    }
    await check();
  }, [check, installationProvider, startModelRetry]);
  const installation = useProviderInstallation(
    serverId,
    installationProvider,
    checkAfterInstallation,
  );
  const { error: installationError, dismissError: dismissInstallationError } = installation;
  const recheck = useCallback(
    async (action?: "check" | "login" | "login-browser" | "login-code" | "submit-code") => {
      const result = await check(action);
      if (result && installationError) dismissInstallationError(installationError);
    },
    [check, installationError, dismissInstallationError],
  );
  // The initial check runs once. Only a pending sign-in starts automatic checks,
  // with one narrow exception: the bounded start-up window armed in
  // `checkAfterInstallation` after OpenCode finishes installing. Ready providers and
  // genuinely failed checks do not keep probing in the background.
  const didInitialCheck = useRef(false);
  const clientRef = useRef(client);
  clientRef.current = client;
  useEffect(() => {
    didInitialCheck.current = false;
    startedLogin.current = false;
  }, [serverId, provider]);
  useEffect(() => {
    if (!client || didInitialCheck.current) return;
    didInitialCheck.current = true;
    active.current = true;
    void checkRef.current();
  }, [client]);
  useEffect(() => {
    active.current = true;
    const invalidate = () => {
      epoch.current++;
    };
    return () => {
      active.current = false;
      invalidate();
      restartController.current?.abort();
      void clientRef.current?.setupProvider(provider, "cancel").catch(() => {});
    };
  }, [provider]);

  useEffect(() => {
    if (state?.login !== "running") {
      loginDeadline.current = null;
      return;
    }
    if (error || !client) return;
    loginDeadline.current ??= Date.now() + 190_000;
    let retired = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (Date.now() >= loginDeadline.current!) {
        setState((current) =>
          current
            ? {
                ...current,
                login: "failed",
                verificationUrl: undefined,
                userCode: undefined,
                acceptsAuthorizationCode: undefined,
              }
            : current,
        );
        setError("Sign-in did not finish in time. Try again. (PROVIDER_SETUP_FAILED)");
        return;
      }
      await checkRef.current();
      if (!retired) timer = setTimeout(poll, 1000);
    };
    timer = setTimeout(poll, 1000);
    return () => {
      retired = true;
      clearTimeout(timer);
    };
  }, [state?.login, error, client]);

  const restartHost = useCallback(async () => {
    if (!client || pending.current) return;
    const controller = new AbortController();
    restartController.current = controller;
    const generation = epoch.current;
    const isCurrent = () =>
      active.current && generation === epoch.current && !controller.signal.aborted;
    pending.current = true;
    setBusy(true);
    setError("");
    setModels("idle");
    try {
      await restartHostAndWait(serverId, "Reload provider models after setup", {
        getStatus: async () => ({
          ...(await client.getDaemonStatus()),
          serverId: client.getLastServerInfoMessage()?.serverId ?? "",
          version: client.getLastServerInfoMessage()?.version ?? null,
        }),
        restartServer: (reason) => client.restartServer(reason),
        signal: controller.signal,
      });
      if (isCurrent()) {
        setRestart(false);
        pending.current = false;
        await checkRef.current();
      }
    } catch {
      if (isCurrent())
        setError(
          "Host restart could not be confirmed. Reconnect, then choose Check again. (PROVIDER_SETUP_FAILED)",
        );
    } finally {
      if (restartController.current === controller) restartController.current = null;
      if (isCurrent()) {
        pending.current = false;
        setBusy(false);
      }
    }
  }, [client, serverId]);
  const finish = useCallback(async () => {
    if (!onReady || !ready) {
      onClose();
      return;
    }
    if (pending.current) return;
    const currentEpoch = epoch.current;
    const isCurrent = () => active.current && currentEpoch === epoch.current;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await onReady();
      if (isCurrent()) onClose();
    } catch {
      if (isCurrent())
        setError(
          "Could not save the provider selection. Try Done again. (ONBOARDING_STORAGE_UNAVAILABLE)",
        );
    } finally {
      pending.current = false;
      if (isCurrent()) setBusy(false);
    }
  }, [onReady, ready, onClose]);
  const catalogInstallUrl = useMemo(
    () => ACP_PROVIDER_CATALOG.find((candidate) => candidate.id === provider)?.installLink,
    [provider],
  );
  const installUrl = installation.unavailableInStore
    ? undefined
    : (state?.installUrl ?? catalogInstallUrl);
  const openInstructions = useCallback(() => {
    if (installUrl)
      void openExternalUrl(installUrl).catch(() =>
        setError("Could not open installation instructions. Try again."),
      );
  }, [installUrl]);
  const header = useMemo(
    () => ({
      title: `Set up ${entry?.label ?? provider}`,
      actions: installUrl ? <InstallationHelp onPress={openInstructions} /> : undefined,
    }),
    [entry?.label, provider, installUrl, openInstructions],
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={520}
      scrollable={!ready}
      desktopHeight="auto"
      snapPoints={setupSnapPoints}
      testID="provider-setup-sheet"
    >
      <ProviderSetupContent
        state={state}
        provider={installationProvider}
        providerName={installationLabel}
        officialSetupUrl={catalogInstallUrl}
        installation={installation}
        busy={busy}
        error={error}
        models={models}
        loadedModels={loadedModels}
        restart={restart}
        startup={startup}
        client={!!client}
        check={recheck}
        remoteSignIn={remoteSignIn}
        chooseSignInMethod={chooseSignInMethod}
        restartHost={restartHost}
        setRestart={setRestart}
        onClose={finish}
        openExternalUrl={openExternalUrl}
        setError={setError}
      />
    </AdaptiveModalSheet>
  );
}
