import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type {
  ProviderApiKeyEntry as ProviderKeyEntry,
  ProviderKeysInput,
} from "@getpaseo/protocol/provider-keys";
import { DIRECT_KEY_SOURCES, type DirectKeyProvider } from "@getpaseo/protocol/direct-key-sources";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { CredentialPoolSection } from "@/features/providers/credential-pool";
import { ProviderSetupSheet } from "@/features/providers/provider-setup";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useProvidersSnapshot, fetchProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useSessionStore } from "@/stores/session-store";
import {
  checksKeyCredentials,
  keySourceAgent,
  type KeySetupAgent,
  type KeySetupOutcome,
} from "./key-sources";
import { KeyForm } from "./key-form";
import {
  completeKeySave,
  findAttemptedKey,
  forgetKeySave,
  keySaveError,
  pendingKeySave,
  rememberKeySave,
  waitForKeyRequest,
  type KeySaveAttempt,
} from "./key-form-save";
import { assertKeyVerificationIdle, verifySavedProviderKey } from "./verify-key";
import { useUnifiedAccounts } from "./unified-accounts";
import { openCodeBucketForSource } from "./opencode-buckets";
import {
  emptyOpenRouterRoutingForm,
  openRouterRoutingFormFromUnknown,
  openRouterRoutingFromForm,
  type OpenRouterRoutingFormState,
} from "./open-router-routing-model";

type NativeProvider = DirectKeyProvider;
interface DirectProviderConnectionsProps {
  serverId: string;
  /** Focus the existing key form for onboarding, without mounting Settings navigation. */
  initialProvider?: KeySetupAgent;
  /** Retire the saved profile before checking, including a save that finishes after close. */
  onKeySaved?: (entry: ProviderKeyEntry) => Promise<unknown>;
  onKeyReady?: (entry: ProviderKeyEntry, signal?: AbortSignal) => Promise<KeySetupOutcome>;
  onClose?: () => void;
  /** Which saved connections the account list shows, so they are not listed a second time. */
  onAccountsListed?(connectionIds: readonly string[]): void;
}

function canSaveKey(input: {
  provider: NativeProvider | null;
  sources: readonly NativeProvider[];
  connected: boolean;
  canManage: boolean;
  formServerId: string | null;
  serverId: string;
  name: string;
  key: string;
  editingId: string | null;
  busy: boolean;
  pending: boolean;
  unknownSave?: boolean;
}): boolean {
  return (
    input.connected &&
    input.canManage &&
    input.formServerId === input.serverId &&
    !input.busy &&
    !input.pending &&
    (input.unknownSave === true ||
      (!!input.provider &&
        input.sources.includes(input.provider) &&
        !!input.name.trim() &&
        (!!input.editingId || !!input.key.trim())))
  );
}

export function ProviderKeySetupSheet(
  props: Required<
    Pick<DirectProviderConnectionsProps, "serverId" | "initialProvider" | "onKeyReady" | "onClose">
  > &
    Pick<DirectProviderConnectionsProps, "onKeySaved">,
) {
  return (
    <DirectProviderConnections key={`${props.serverId}/${props.initialProvider}`} {...props} />
  );
}

export function DirectProviderConnections({
  serverId,
  initialProvider,
  onKeySaved,
  onKeyReady,
  onClose,
  onAccountsListed,
}: DirectProviderConnectionsProps) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "providerKeys");
  const nativeAccountProviders = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.providerNativeAccounts,
  );
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const { refresh } = useProvidersSnapshot(serverId);
  const queryClient = useQueryClient();
  const { config: daemonConfig, patchConfig } = useDaemonConfig(serverId, ["providers"]);
  const [entries, setEntries] = useState<ProviderKeyEntry[]>([]);
  const [sources, setSources] = useState<NativeProvider[]>(["claude", "codex"]);
  const [listedServerId, setListedServerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const epoch = useRef(0);
  const saving = useRef<number | null>(null);
  const saveRequest = useRef<AbortController | null>(null);
  const [unknownSave, setUnknownSave] = useState<KeySaveAttempt | null>(() =>
    pendingKeySave(serverId),
  );
  const [form, setForm] = useState(false);
  const [formServerId, setFormServerId] = useState<string | null>(null);
  const [setup, setSetup] = useState<string | null>(null);
  const [provider, setProvider] = useState<NativeProvider | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [providerSearch, setProviderSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [routingDraft, setRoutingDraft] = useState<OpenRouterRoutingFormState>(() =>
    emptyOpenRouterRoutingForm(),
  );
  const [error, setError] = useState("");
  const [unverified, setUnverified] = useState(false);
  const generation = useRef(0);
  const currentServerId = useRef(serverId);
  currentServerId.current = serverId;
  const keyClient = client as typeof client & {
    providerKeys?: (
      input: import("@getpaseo/protocol/provider-keys").ProviderKeysInput,
    ) => Promise<{ entries: ProviderKeyEntry[]; sources?: NativeProvider[]; diagnostic?: string }>;
  };
  const load = useCallback(async () => {
    if (!connected || !supported || !canManage || !keyClient?.providerKeys) return;
    const current = generation.current;
    setLoading(true);
    try {
      const result = await keyClient.providerKeys({ operation: "list", catalogVersion: 2 });
      if (current === generation.current) {
        if (result.diagnostic) setError(result.diagnostic);
        else {
          setEntries(
            result.entries.filter(
              (entry): entry is ProviderKeyEntry => entry.kind !== "cli-account",
            ),
          );
          setSources(result.sources ?? ["claude", "codex"]);
          setListedServerId(serverId);
        }
      }
    } catch {
      if (current === generation.current)
        setError("Saved keys are unavailable. Reconnect and try again.");
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [canManage, connected, keyClient, serverId, supported]);
  useEffect(() => {
    setForm(false);
    setBusy(false);
    setFormServerId(null);
    setProvider(null);
    setPickerOpen(false);
    setProviderSearch("");
    setEditingId(null);
    setName("");
    setKey("");
    setRoutingDraft(emptyOpenRouterRoutingForm());
    setUnverified(false);
    const uncertain = pendingKeySave(serverId);
    setUnknownSave(uncertain);
    setSetup(null);
    if (!canManage) {
      setKey("");
    }
    if (initialProvider && canManage && supported) {
      const nativeSource = initialProvider === "claude" || initialProvider === "codex";
      setProvider(uncertain?.provider ?? (nativeSource ? initialProvider : null));
      setName(uncertain?.name ?? "");
      setEditingId(uncertain?.id ?? null);
      setPickerOpen(!uncertain && !nativeSource);
      setForm(true);
      setFormServerId(serverId);
    }
  }, [canManage, serverId, initialProvider, supported]);
  useEffect(() => {
    generation.current += 1;
    setEntries([]);
    setListedServerId(null);
    setError("");
    setRoutingDraft(emptyOpenRouterRoutingForm());
    setUnverified(false);
    setLoading(false);
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load, serverId]);
  const openRouterRoutingResult = useMemo(
    () =>
      provider === "openrouter"
        ? openRouterRoutingFromForm(routingDraft)
        : { config: null, error: null },
    [provider, routingDraft],
  );
  const persistOpenRouterRouting = useCallback(
    async (input: {
      provider: NativeProvider | null;
      savedId?: string;
      editingExisting: boolean;
      editingId: string | null;
      diagnostic: boolean;
      attempt: KeySaveAttempt;
      isCurrent: () => boolean;
    }): Promise<boolean> => {
      const targetId = input.savedId ?? (input.editingExisting ? input.editingId : null);
      if (input.provider !== "openrouter" || input.diagnostic || !targetId) return true;
      try {
        await patchConfig({
          providers: {
            [targetId]: {
              // An empty object clears routing; the host normalizes no preferences to none.
              openRouterRouting: openRouterRoutingResult.config ?? {},
            },
          },
        });
        return true;
      } catch {
        if (!input.isCurrent()) return false;
        forgetKeySave(serverId, input.attempt);
        setEditingId(targetId);
        setUnknownSave(null);
        setKey("");
        setError(
          "Key saved, but OpenRouter routing could not be saved. Try again. (PROVIDER_KEY_CHECK_FAILED)",
        );
        return false;
      }
    },
    [openRouterRoutingResult, patchConfig, serverId],
  );

  // A save owns its busy state and form close until the selected host changes or the
  // section unmounts. A connection/client identity change re-runs `load`, which must
  // not strand a confirmed save behind a spinner.
  useEffect(
    () => () => {
      epoch.current += 1;
      saveRequest.current?.abort();
    },
    [serverId],
  );
  // eslint-disable-next-line complexity -- Bounded write, verification and exact-reconciliation state machine.
  const save = useCallback(async () => {
    if (
      !provider ||
      !keyClient?.providerKeys ||
      !canSaveKey({
        provider,
        sources,
        connected,
        canManage,
        formServerId,
        serverId,
        name,
        key,
        editingId,
        busy,
        pending: saving.current === epoch.current,
        unknownSave: !!unknownSave,
      })
    )
      return;
    if (openRouterRoutingResult.error) {
      setError(openRouterRoutingResult.error);
      return;
    }
    if (unknownSave && !unknownSave.finished) {
      setError(
        "The save is still finishing on this computer. Check again when it finishes. (PROVIDER_KEY_CHECK_FAILED)",
      );
      return;
    }
    const current = epoch.current;
    const request = new AbortController();
    saveRequest.current = request;
    const isSelected = () => current === epoch.current && currentServerId.current === serverId;
    const isCurrent = () => isSelected() && !request.signal.aborted;
    saving.current = current;
    setBusy(true);
    setError("");
    setPickerOpen(false);
    let persisted = false;
    let responseReceived = false;
    let writeStarted = false;
    const attempt = unknownSave ?? {
      provider,
      name: name.trim(),
      id: editingId,
      editing: !!editingId,
      finished: false,
    };
    // An edit owns a stable entry id. A reconciliation read can prove that entry
    // still exists, but it cannot prove the new credential replaced the old one.
    const editingExisting = attempt.editing;
    try {
      const task = (async () => {
        if (!unknownSave) {
          assertKeyVerificationIdle(serverId, attempt);
          const existing = rememberKeySave(serverId, attempt);
          if (existing !== attempt) {
            setUnknownSave(existing);
            setProvider(existing.provider);
            setName(existing.name);
            setError(
              "A previous key save is unconfirmed. Check its result before adding another key. (PROVIDER_KEY_CHECK_FAILED)",
            );
            return;
          }
          setUnknownSave(attempt);
          writeStarted = true;
        }
        let command: ProviderKeysInput;
        if (unknownSave) {
          command = { operation: "list", catalogVersion: 2 };
        } else if (editingId) {
          command = {
            operation: "edit",
            catalogVersion: 2,
            id: editingId,
            name: name.trim(),
            ...(key.trim() ? { apiKey: key.trim() } : {}),
          };
        } else {
          command = {
            operation: "save",
            catalogVersion: 2,
            provider,
            name: name.trim(),
            apiKey: key.trim(),
          };
        }
        const result = await keyClient.providerKeys(command);
        responseReceived = true;
        if (unknownSave) {
          if (!isCurrent()) return;
          // An edit is identified by its stable id even when the write's new name
          // did not land. A create still uses the exact provider/name identity.
          const saved =
            !result.diagnostic &&
            (editingExisting
              ? result.entries.find(
                  (entry): entry is ProviderKeyEntry =>
                    entry.kind !== "cli-account" && entry.id === unknownSave.id,
                )
              : findAttemptedKey(result.entries, unknownSave));
          if (!saved) {
            setError(
              "The save result is still unknown. Review this key in Connections before adding it again. (PROVIDER_KEY_CHECK_FAILED)",
            );
            return;
          }
          setEntries(
            result.entries.filter(
              (entry): entry is ProviderKeyEntry => entry.kind !== "cli-account",
            ),
          );
          setSources(result.sources ?? sources);
          setListedServerId(serverId);
          if (editingExisting) {
            // The inventory can only confirm the entry, not the new credential.
            // Do not verify the old key or claim the edit succeeded.
            setEditingId(saved.id);
            forgetKeySave(serverId, unknownSave);
            setUnknownSave(null);
            setError(
              "The key entry is still saved, but this edit could not be confirmed. The key may not have changed. Re-enter the key if needed and save again to retry the edit, or review it in Connections. (PROVIDER_KEY_CHECK_FAILED)",
            );
            return;
          }
          setEditingId(saved.id);
        }
        const saved = findAttemptedKey(result.entries, attempt);
        if (saved) attempt.id = saved.id;
        persisted = !result.diagnostic;
        const routed = await persistOpenRouterRouting({
          provider,
          ...(saved ? { savedId: saved.id } : {}),
          editingExisting,
          editingId,
          diagnostic: Boolean(result.diagnostic),
          attempt,
          isCurrent,
        });
        if (!routed) return;
        const outcome = await completeKeySave(result, {
          provider: attempt.provider,
          name: attempt.name,
          isCurrent,
          onKeySaved,
          onKeyReady,
          signal: request.signal,
          onPrepared: () => {
            attempt.prepared = true;
          },
        });
        if (!isCurrent()) return;
        forgetKeySave(serverId, attempt);
        setUnknownSave(null);
        if (result.diagnostic) {
          setError(result.diagnostic);
          return;
        }
        setEntries(
          result.entries.filter((entry): entry is ProviderKeyEntry => entry.kind !== "cli-account"),
        );
        setSources(result.sources ?? sources);
        setListedServerId(serverId);
        // A key added in Settings is ready to use at once; onboarding activates through
        // its own verification (onKeyReady). Replacing an existing key keeps its current state.
        let notEnabled = false;
        if (!onKeyReady && !editingExisting && saved) {
          try {
            await patchConfig({ providers: { [saved.id]: { enabled: true } } });
            // The list in hand predates the change; show the key as on.
            if (isCurrent()) await load();
          } catch {
            notEnabled = true;
          }
        }
        if (outcome === "unverified") {
          setUnverified(true);
          setKey("");
          return;
        }
        setKey("");
        setName("");
        setForm(false);
        setEditingId(null);
        if (onKeyReady) onClose?.();
        else await refresh();
        if (notEnabled && isCurrent())
          setError(
            "Key saved, but it could not be turned on. Turn it on in Providers to use it. (PROVIDER_KEY_CHECK_FAILED)",
          );
      })();
      void task.then(
        () => {
          attempt.finished = true;
          return undefined;
        },
        () => {
          attempt.finished = true;
          return undefined;
        },
      );
      await waitForKeyRequest(task, request);
    } catch (failure) {
      // The write succeeded and its entry is known. A later verification failure
      // must never leave the create form able to submit a second key.
      if (isSelected() && responseReceived && attempt.prepared && onKeyReady) {
        if (editingExisting) {
          setEditingId(attempt.id);
          forgetKeySave(serverId, attempt);
          setUnknownSave(null);
          setError(
            "The key entry was saved, but this edit could not be verified. Try saving again to re-check, or review it in Connections. (PROVIDER_KEY_CHECK_FAILED)",
          );
        } else if (attempt.id) {
          // Blank key keeps the saved credential; Save changes can only re-check
          // or replace this entry, never create a duplicate.
          setEditingId(attempt.id);
          setKey("");
          forgetKeySave(serverId, attempt);
          setUnknownSave(null);
          setError(keySaveError(true, attempt.provider, failure));
        } else {
          setError(
            "The save may have finished, but its entry could not be identified. Check the save result before adding this key again. (PROVIDER_KEY_CHECK_FAILED)",
          );
        }
        return;
      }
      if (isSelected() && writeStarted && !responseReceived && !unknownSave) {
        setUnknownSave(attempt);
        setError(
          "The save result is unknown. Check the save result before adding this key again. (PROVIDER_KEY_CHECK_FAILED)",
        );
        return;
      }
      if (isSelected())
        setError(
          persisted && !onKeyReady
            ? "Key saved. Could not refresh models. Reload models in Settings to try again. (PROVIDER_KEY_CHECK_FAILED)"
            : keySaveError(!!onKeyReady, provider, failure),
        );
    } finally {
      if (saveRequest.current === request) saveRequest.current = null;
      if (saving.current === current) saving.current = null;
      if (current === epoch.current) setBusy(false);
    }
  }, [
    busy,
    canManage,
    connected,
    editingId,
    formServerId,
    key,
    keyClient,
    name,
    provider,
    refresh,
    serverId,
    sources,
    onKeyReady,
    onKeySaved,
    onClose,
    patchConfig,
    load,
    unknownSave,
    openRouterRoutingResult,
    persistOpenRouterRouting,
  ]);
  const keyActionsAvailable = canManage && connected && supported && !busy;
  const toggleKey = useCallback(
    async (entry: ProviderKeyEntry, requireReady = false) => {
      if (!keyActionsAvailable || !client) {
        if (requireReady) throw new Error("PROVIDER_KEY_CHECK_FAILED");
        return;
      }
      if (!entry.enabled && !checksKeyCredentials(entry.provider)) return;
      const current = epoch.current;
      if (saving.current === current) return;
      const isCurrent = () => current === epoch.current && currentServerId.current === serverId;
      saving.current = current;
      setBusy(true);
      setError("");
      const setEnabled = (enabled: boolean) =>
        patchConfig({ providers: { [entry.id]: { enabled } } });
      let missingTool = false;
      try {
        if (entry.enabled && !requireReady) await setEnabled(false);
        else {
          await verifySavedProviderKey(entry, {
            checkProvider: async (id) => {
              const result = await client.setupProvider(id, "check");
              if (!result.installed && isCurrent()) {
                missingTool = true;
                setSetup(entry.id);
              }
              return result;
            },
            enableProvider: () => setEnabled(true),
            disableProvider: () => setEnabled(false),
            refreshProviders: async (ids) => {
              await refresh(ids);
              const snapshot = await fetchProvidersSnapshot({
                client,
                queryClient,
                serverId,
                cwd: null,
              });
              return snapshot.entries.map((candidate) => ({
                provider: candidate.provider,
                status: candidate.enabled ? candidate.status : "disabled",
                modelCount: candidate.models?.length ?? 0,
              }));
            },
            isCurrent,
            verificationScope: serverId,
          });
        }
        if (!isCurrent()) return;
        await load();
        if (entry.enabled) await refresh([entry.id]);
      } catch (failure) {
        if (requireReady) throw failure;
        if (isCurrent() && !missingTool) setError(keySaveError(true, entry.provider, failure));
      } finally {
        if (saving.current === current) saving.current = null;
        if (isCurrent()) setBusy(false);
      }
    },
    [keyActionsAvailable, client, load, patchConfig, queryClient, refresh, serverId],
  );
  const openForm = useCallback(
    (selected: NativeProvider | null, entry?: ProviderKeyEntry) => {
      if (unknownSave) {
        setProvider(unknownSave.provider);
        setName(unknownSave.name);
        setRoutingDraft(emptyOpenRouterRoutingForm());
        setForm(true);
        setFormServerId(serverId);
        return;
      }
      setProvider(selected);
      setName(entry?.name ?? "");
      setKey("");
      setError("");
      const savedProvider =
        entry && selected === "openrouter"
          ? (daemonConfig?.providers?.[entry.id] as { openRouterRouting?: unknown } | undefined)
          : undefined;
      setRoutingDraft(openRouterRoutingFormFromUnknown(savedProvider?.openRouterRouting));
      setEditingId(entry?.id ?? null);
      setPickerOpen(selected === null);
      setProviderSearch("");
      setForm(true);
      setFormServerId(serverId);
    },
    [daemonConfig?.providers, serverId, unknownSave],
  );
  const editKey = useCallback(
    (entry: ProviderKeyEntry) => openForm(entry.provider, entry),
    [openForm],
  );
  const resetForm = useCallback(() => {
    epoch.current += 1;
    saveRequest.current?.abort();
    setBusy(false);
    setForm(false);
    setFormServerId(null);
    setKey("");
    setRoutingDraft(emptyOpenRouterRoutingForm());
    setError("");
    setUnverified(false);
    setEditingId(null);
    setPickerOpen(false);
    setProviderSearch("");
    onClose?.();
  }, [onClose]);
  const togglePicker = useCallback(() => setPickerOpen((open) => !open), []);
  const chooseSource = useCallback((source: NativeProvider) => {
    setProvider(source);
    setPickerOpen(false);
    setUnverified(false);
  }, []);
  const sourceOptions = useMemo(
    () =>
      DIRECT_KEY_SOURCES.filter(
        (source) =>
          sources.includes(source.id) && (!initialProvider || source.agent === initialProvider),
      ).sort((left, right) => {
        const preferred = ["opencode-zen", "opencode-go"];
        if (initialProvider === "opencode") {
          const rank = (id: string) => {
            const index = preferred.indexOf(id);
            return index < 0 ? preferred.length : index;
          };
          const difference = rank(left.id) - rank(right.id);
          if (difference) return difference;
        }
        return left.label.localeCompare(right.label);
      }),
    [sources, initialProvider],
  );
  const visibleSources = useMemo(
    () =>
      sourceOptions.filter((source) =>
        `${source.label} ${source.id} ${source.agent === "pi" ? "Pi" : source.agent}`
          .toLowerCase()
          .includes(providerSearch.trim().toLowerCase()),
      ),
    [sourceOptions, providerSearch],
  );
  const addKey = useCallback(() => openForm(null), [openForm]);
  const closeProviderSetup = useCallback(() => setSetup(null), []);
  const setupKey = entries.find((entry) => entry.id === setup);
  const authenticateSetupKey = useCallback(async () => {
    if (setupKey) await toggleKey(setupKey, true);
  }, [setupKey, toggleKey]);
  const keyFormHeader = useMemo(() => {
    const bucket = provider ? openCodeBucketForSource(provider) : undefined;
    if (bucket)
      return { title: editingId ? `Edit ${bucket.label} account` : `Add ${bucket.label} account` };
    return { title: editingId ? "Edit provider key" : "Add provider key" };
  }, [editingId, provider]);
  const accounts = useUnifiedAccounts({
    serverId,
    keys: entries,
    nativeAccountProviders,
    toggleKey,
    editKey,
    addKey,
    onAccountsListed,
  });
  return (
    <>
      {/* Onboarding focuses the key form alone. */}
      {initialProvider ? null : (
        <CredentialPoolSection serverId={serverId} screen={accounts.screen(error)} />
      )}
      {accounts.sheets}
      {form && canManage && formServerId === serverId ? (
        <AdaptiveModalSheet
          visible
          onClose={resetForm}
          header={keyFormHeader}
          desktopMaxWidth={460}
        >
          <KeyForm
            initialProvider={initialProvider}
            sourceOptions={sourceOptions}
            visibleSources={visibleSources}
            provider={provider}
            editingId={editingId}
            pickerOpen={pickerOpen}
            providerSearch={providerSearch}
            name={name}
            busy={busy}
            error={error}
            unverified={unverified}
            unknownSave={!!unknownSave}
            loading={loading}
            sourcesLoaded={listedServerId === serverId}
            checking={!!onKeyReady}
            canSave={
              canSaveKey({
                connected,
                canManage,
                formServerId,
                serverId,
                name,
                key,
                editingId,
                busy,
                pending: saving.current === epoch.current,
                provider,
                sources,
                unknownSave: !!unknownSave,
              }) && !openRouterRoutingResult.error
            }
            onPickerToggle={togglePicker}
            onSearch={setProviderSearch}
            onSource={chooseSource}
            onName={setName}
            onKey={setKey}
            onSave={save}
            onCancel={resetForm}
            openRouterRouting={provider === "openrouter" ? routingDraft : null}
            onOpenRouterRoutingChange={setRoutingDraft}
            openRouterRoutingError={
              provider === "openrouter" ? openRouterRoutingResult.error : null
            }
          />
        </AdaptiveModalSheet>
      ) : null}
      {setup ? (
        <ProviderSetupSheet
          serverId={serverId}
          provider={setup}
          installationProvider={setupKey ? keySourceAgent(setupKey.provider) : undefined}
          onAuthenticated={setupKey ? authenticateSetupKey : undefined}
          onClose={closeProviderSetup}
        />
      ) : null}
    </>
  );
}
