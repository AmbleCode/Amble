import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import {
  isNativeAccountProvider,
  NATIVE_ACCOUNT_LABELS,
  type NativeAccountProvider,
} from "@getpaseo/protocol/native-cli-accounts";
import type { PoolConnectionSummary, PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import type {
  ProviderApiKeyEntry as ProviderKeyEntry,
  ProviderKeysInput,
} from "@getpaseo/protocol/provider-keys";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import {
  missingAgentForConnection,
  missingAgentForSignIn,
  type CredentialPoolSection,
  type PoolCliAgent,
} from "@/features/providers/credential-pool";
import { ProviderSetupSheet } from "@/features/providers/provider-setup";
import { useRemoteSignIn } from "@/features/providers/provider-setup/use-remote-sign-in";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useProviderSettingsStore } from "@/stores/provider-settings-store";
import { checksKeyCredentials } from "./key-sources";
import { useCopySignIn } from "./copy-sign-in";
import { MultiAccountCaution, ProviderGroupFooter } from "./multi-account-notice";
import { AccountForm, NativeAccounts } from "./native-accounts";

type Screen = NonNullable<ComponentProps<typeof CredentialPoolSection>["screen"]>;

type Sheet =
  | { kind: "add"; agent: NativeAccountProvider }
  | { kind: "rename"; account: PoolConnectionSummary; name: string }
  | { kind: "signIn"; account: PoolConnectionSummary }
  | { kind: "install"; account: PoolConnectionSummary; agent: string };

const ACCOUNT_FAILED =
  "The account could not be changed. Refresh and retry. (PROVIDER_ACCOUNT_UPDATE_FAILED)";

/** The agent whose terms apply to a pool provider's accounts. */
function noticeAgent(provider: string): NativeAccountProvider | undefined {
  if (provider === "anthropic") return "claude";
  if (provider === "openai-codex") return "codex";
  if (provider.startsWith("opencode")) return "opencode";
  return isNativeAccountProvider(provider) ? provider : undefined;
}

/**
 * Agents the pool can sign in itself. Add account lists them once and then asks which way to sign
 * in: a browser code, or the agent's own CLI (owner request 2026-12-12).
 */
const POOL_SIGN_IN_AGENTS: ReadonlySet<NativeAccountProvider> = new Set(["claude", "codex"]);

/** The CLI sign-in choices Add account offers: each agent the computer supports, minus the pool's. */
export function addAccountCliAgents(providers: readonly string[] | undefined) {
  return (providers ?? [])
    .filter(isNativeAccountProvider)
    .filter((agent) => !POOL_SIGN_IN_AGENTS.has(agent))
    .map((agent) => ({ id: agent, label: NATIVE_ACCOUNT_LABELS[agent] }));
}

/** Claude and Codex, where the computer can also run their own CLI sign-in. */
export function poolSignInCliAgents(providers: readonly string[] | undefined) {
  return (["claude", "codex"] as const).filter((agent) => providers?.includes(agent));
}

/**
 * The saved-connection flows behind the one Accounts and keys list: keys keep this screen's
 * check-before-enable flow, signed-in accounts keep their CLI's own sign-in.
 */
export function useUnifiedAccounts({
  serverId,
  keys,
  nativeAccountProviders,
  toggleKey,
  editKey,
  addKey,
  onAccountsListed,
}: {
  serverId: string;
  keys: readonly ProviderKeyEntry[];
  nativeAccountProviders: readonly string[] | undefined;
  toggleKey(entry: ProviderKeyEntry): Promise<void>;
  editKey(entry: ProviderKeyEntry): void;
  addKey(): void;
  onAccountsListed?(connectionIds: readonly string[]): void;
}) {
  const client = useHostRuntimeClient(serverId);
  const remoteSignIn = useRemoteSignIn(serverId);
  const { refresh, entries: providerEntries } = useProvidersSnapshot(serverId);
  const { patchConfig } = useDaemonConfig(serverId);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [changes, setChanges] = useState(0);
  const [failure, setFailure] = useState("");
  // A late answer for a closed sheet or another computer must not act.
  const current = useRef(serverId);
  current.current = serverId;
  useEffect(() => {
    setSheet(null);
    setFailure("");
  }, [serverId]);
  const changed = useCallback(() => setChanges((value) => value + 1), []);
  const close = useCallback(() => {
    setSheet(null);
    changed();
  }, [changed]);

  const copies = useCopySignIn({ serverId, onChanged: changed, onFailure: setFailure });
  const { supported: copiesSupported, start: startCopy, noteSupport } = copies;
  const onListed = useCallback(
    (ids: readonly string[], replacesAccounts: boolean) => {
      noteSupport(replacesAccounts);
      onAccountsListed?.(ids);
    },
    [noteSupport, onAccountsListed],
  );
  const openProvider = useProviderSettingsStore((state) => state.open);

  const keyFor = useCallback(
    (connection: PoolConnectionSummary) => keys.find((entry) => entry.id === connection.id),
    [keys],
  );

  const setAccountEnabled = useCallback(
    async (account: PoolConnectionSummary, enabled: boolean) => {
      setFailure("");
      try {
        await patchConfig({ providers: { [account.id]: { enabled } } });
        await refresh([account.id]);
      } catch {
        if (current.current === serverId) setFailure(ACCOUNT_FAILED);
      }
      if (current.current === serverId) changed();
    },
    [changed, patchConfig, refresh, serverId],
  );

  const accountName = useCallback(
    async (account: PoolConnectionSummary) => {
      const result = await client?.providerKeys({ operation: "list-accounts", catalogVersion: 3 });
      const entry = result?.entries.find((item) => item.id === account.id);
      if (current.current !== serverId) return;
      if (entry) setSheet({ kind: "rename", account, name: entry.name });
      else setFailure(ACCOUNT_FAILED);
    },
    [client, serverId],
  );

  const connections = useMemo<Screen["connections"]>(
    () => ({
      describe: (connection) => {
        const missingAgent = missingAgentForConnection(connection.id, providerEntries);
        const missing = missingAgent ? { missingAgent } : {};
        if (connection.kind === "account") return { canTurnOn: true, checked: true, ...missing };
        const checked = checksKeyCredentials(connection.provider as ProviderKeyEntry["provider"]);
        return { canTurnOn: checked, checked, ...missing };
      },
      setUpAgent: (connection, agent) =>
        setSheet({ kind: "install", account: connection, agent: agent.agent }),
      ...(copiesSupported
        ? {
            signInAgain: (entry: PoolEntrySummary) =>
              void startCopy(entry.provider === "anthropic" ? "claude" : "codex", entry),
          }
        : {}),
      removing: async (connection) => {
        // Best effort: a sign-in left running would write into a folder being deleted.
        if (connection.providerCopy)
          await client?.setupProvider(connection.id, "cancel").catch(() => undefined);
      },
      toggle: (connection) => {
        if (connection.providerCopy) return void setAccountEnabled(connection, !connection.enabled);
        const entry = connection.kind === "key" ? keyFor(connection) : undefined;
        if (entry) void toggleKey(entry);
        else if (connection.kind === "key") setFailure(ACCOUNT_FAILED);
        else if (connection.enabled) void setAccountEnabled(connection, false);
        // The pool already holds its own login; a CLI account is on once its sign-in verifies.
        else if (!connection.cliSignIn) void setAccountEnabled(connection, true);
        else setSheet({ kind: "signIn", account: connection });
      },
      edit: (connection) => {
        // A copy is renamed and configured on its own provider page.
        if (connection.providerCopy) return openProvider({ serverId, provider: connection.id });
        if (connection.kind === "account") return void accountName(connection);
        const entry = keyFor(connection);
        if (entry) editKey(entry);
        else setFailure(ACCOUNT_FAILED);
      },
      signIn: (connection) => setSheet({ kind: "signIn", account: connection }),
    }),
    [
      accountName,
      client,
      copiesSupported,
      editKey,
      keyFor,
      openProvider,
      providerEntries,
      serverId,
      setAccountEnabled,
      startCopy,
      toggleKey,
    ],
  );

  const flows = useMemo<Screen["flows"]>(
    () => ({
      apiKey: addKey,
      cliAgents: addAccountCliAgents(nativeAccountProviders),
      signInCliAgents: poolSignInCliAgents(nativeAccountProviders),
      cliSignIn: (agent) => {
        if (isNativeAccountProvider(agent)) setSheet({ kind: "add", agent });
      },
      ...(copiesSupported ? { copySignIn: (agent: PoolCliAgent) => void startCopy(agent) } : {}),
      missingAgent: (provider) => missingAgentForSignIn(provider, providerEntries),
    }),
    [addKey, copiesSupported, nativeAccountProviders, providerEntries, startCopy],
  );

  // Installing the agent changes what the computer reports; read it again on close.
  const closeInstall = useCallback(() => {
    if (sheet?.kind === "install") void refresh([sheet.account.id, sheet.agent]).catch(() => {});
    close();
  }, [close, refresh, sheet]);

  const groupFooter = useCallback((provider: string) => {
    const agent = noticeAgent(provider);
    return agent ? <ProviderGroupFooter provider={agent} /> : null;
  }, []);
  const header = useMemo(() => <MultiAccountCaution />, []);
  const revision = useMemo(() => ({ keys, changes }), [keys, changes]);
  const screen = useCallback(
    (error: string): Screen => ({
      connections,
      flows,
      revision,
      onListed,
      notice: failure || error || undefined,
      header,
      groupFooter,
    }),
    [connections, failure, flows, groupFooter, header, onListed, revision],
  );

  const verify = useCallback(async () => {
    if (!client || sheet?.kind !== "signIn") return;
    const result = await client.providerKeys({
      operation: "verify-account",
      id: sheet.account.id,
    });
    if (result.diagnostic) throw new Error("PROVIDER_ACCOUNT_SAVE_FAILED");
    await refresh([sheet.account.id]);
    changed();
  }, [changed, client, refresh, sheet]);
  const save = useCallback((input: ProviderKeysInput) => client!.providerKeys(input), [client]);
  const renameEntry = useMemo(
    () =>
      sheet?.kind === "rename"
        ? {
            id: sheet.account.id,
            provider: sheet.account.provider as NativeAccountProvider,
            name: sheet.name,
            enabled: sheet.account.enabled,
            kind: "cli-account" as const,
          }
        : undefined,
    [sheet],
  );
  const addHeader = useMemo(
    () => ({
      title: sheet?.kind === "add" ? `Add ${NATIVE_ACCOUNT_LABELS[sheet.agent]} account` : "",
    }),
    [sheet],
  );

  let sheets = null;
  if (sheet?.kind === "add")
    sheets = (
      <AdaptiveModalSheet visible onClose={close} header={addHeader} desktopMaxWidth={520}>
        <NativeAccounts serverId={serverId} provider={sheet.agent} />
      </AdaptiveModalSheet>
    );
  else if (sheet?.kind === "rename" && renameEntry)
    sheets = (
      <AccountForm
        key={sheet.account.id}
        provider={renameEntry.provider}
        entry={renameEntry}
        save={save}
        onSaved={close}
        onClose={close}
      />
    );
  else if (sheet?.kind === "install")
    sheets = (
      <ProviderSetupSheet
        serverId={serverId}
        provider={sheet.account.id}
        installationProvider={sheet.agent}
        onClose={closeInstall}
      />
    );
  else if (sheet?.kind === "signIn" && sheet.account.providerCopy)
    sheets = (
      <ProviderSetupSheet
        serverId={serverId}
        chooseSignInMethod
        remoteSignIn={remoteSignIn}
        provider={sheet.account.id}
        installationProvider={sheet.account.provider as NativeAccountProvider}
        onClose={close}
      />
    );
  else if (sheet?.kind === "signIn")
    sheets = (
      <ProviderSetupSheet
        serverId={serverId}
        provider={sheet.account.id}
        installationProvider={sheet.account.provider as NativeAccountProvider}
        onClose={close}
        chooseSignInMethod
        remoteSignIn={remoteSignIn}
        onAuthenticated={verify}
      />
    );

  if (copies.pending)
    sheets = (
      <ProviderSetupSheet
        serverId={serverId}
        chooseSignInMethod
        remoteSignIn={remoteSignIn}
        provider={copies.pending.copyId}
        installationProvider={copies.pending.agent}
        onClose={copies.finish}
        onAuthenticated={copies.authenticated}
      />
    );

  return { screen, sheets };
}
