import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ChevronRight, Server } from "lucide-react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  isNativeAccountProvider,
  type NativeAccountProvider,
} from "@getpaseo/protocol/native-cli-accounts";
import type {
  ProviderApiKeyEntry as ProviderKeyEntry,
  ProviderKeysInput,
} from "@getpaseo/protocol/provider-keys";
import type { ProviderStatus } from "@getpaseo/protocol/agent-types";
import { DIRECT_KEY_SOURCES, type DirectKeyProvider } from "@getpaseo/protocol/direct-key-sources";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getProviderIcon } from "@/components/provider-icons";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { CredentialPoolSection } from "@/features/providers/credential-pool";
import { LocalModelsSheet } from "@/features/models/local-models";
import {
  groupLocalModelProviders,
  reportedModelStatus,
} from "@/features/models/local-models/provider-groups";
import { ProviderSetupSheet } from "@/features/providers/provider-setup";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useProvidersSnapshot, fetchProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { settingsStyles } from "@/styles/settings";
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
import { NativeAccounts } from "./native-accounts";
import { useUnifiedAccounts } from "./unified-accounts";
import { OpenCodeAccounts } from "./opencode-accounts";
import {
  openCodeAccountBuckets,
  openCodeBucketForSource,
  openCodeKeyEntries,
} from "./opencode-buckets";
import { SavedKeyRow } from "./saved-key-row";

type NativeProvider = DirectKeyProvider;
const ThemedChevron = withUnistyles(ChevronRight);
const mutedIcon = (theme: import("@/styles/theme").Theme) => ({
  color: theme.colors.foregroundMuted,
});

const foregroundIcon = (theme: import("@/styles/theme").Theme) => ({
  color: theme.colors.foreground,
});
const ThemedServer = withUnistyles(Server);
function providerPressStyle({
  pressed,
  hovered,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [settingsStyles.row, styles.providerRow, (pressed || hovered) && styles.rowActive];
}
function ProviderHeader({
  id,
  label,
  title,
  status,
  open,
  onExpand,
  iconProvider,
  serverId,
  local = false,
}: {
  id: string;
  label: string;
  title: string;
  status: string;
  open: boolean;
  onExpand(id: string | null): void;
  iconProvider: string;
  serverId: string;
  local?: boolean;
}) {
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  const toggle = useCallback(() => onExpand(open ? null : id), [onExpand, open, id]);
  const Icon = useMemo(
    () =>
      withUnistyles(
        getProviderIcon(
          iconProvider === "opencode-zen" || iconProvider === "opencode-go"
            ? "opencode"
            : iconProvider,
          serverId,
        ),
      ),
    [iconProvider, serverId],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      onPress={toggle}
      style={providerPressStyle}
      testID={`direct-provider-${iconProvider}`}
    >
      <View style={styles.providerIdentity}>
        <View style={open ? styles.chevronOpen : undefined}>
          <ThemedChevron size={16} uniProps={mutedIcon} />
        </View>
        <View style={styles.providerIcon} testID={`direct-provider-icon-${iconProvider}`}>
          {local ? (
            <ThemedServer size={20} uniProps={foregroundIcon} />
          ) : (
            <Icon size={20} uniProps={foregroundIcon} />
          )}
        </View>
        <View style={styles.providerText}>
          <Text style={settingsStyles.rowTitle}>{title}</Text>
          <Text style={settingsStyles.rowHint}>{status}</Text>
        </View>
      </View>
    </Pressable>
  );
}
function ProviderAction<Id extends string>({
  id,
  onAction,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "onPress"> & {
  id: Id;
  onAction(id: Id): void;
  children: ReactNode;
}) {
  const action = useCallback(() => onAction(id), [onAction, id]);
  return (
    <Button {...props} onPress={action}>
      {children}
    </Button>
  );
}

function ConnectionControls({
  connected,
  canManage,
  supported,
  isCompact,
  addKey,
}: {
  connected: boolean;
  canManage: boolean;
  supported: boolean;
  isCompact: boolean;
  addKey?(): void;
}) {
  return (
    <>
      {!connected ? (
        <Text style={styles.muted}>
          This computer is offline. Reconnect to manage its providers.
        </Text>
      ) : null}
      {connected ? (
        <View style={[styles.actions, isCompact ? styles.compactActions : null]}>
          {canManage && supported && addKey ? (
            <Button
              size="sm"
              variant="secondary"
              accessibilityLabel="Add provider key"
              onPress={addKey}
            >
              {isCompact ? "Add key" : "Add provider key"}
            </Button>
          ) : null}
          {canManage && !supported ? (
            <Text style={styles.muted}>Update this computer to add direct provider keys.</Text>
          ) : null}
          {!canManage ? (
            <Text style={styles.muted}>
              Only an owner of this computer can manage provider keys and setup.
            </Text>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

function agentRowHint(local: boolean): string {
  if (local) return "Manage this computer's compatible model endpoint.";
  return "Agent sign-in and software setup are managed separately from API keys.";
}

/**
 * With one list of accounts and keys (the pool's), Connections shows only that list. Agent status,
 * setup and local endpoints live in AI & agents > Providers (owner decision 2026-11-27). The list
 * keeps its position so it never remounts when the layout switches.
 */
function orderConnections(input: {
  /** Onboarding focuses the key form alone. */
  onboarding: boolean;
  unified: boolean;
  legacy: ReactNode;
  notice: ReactNode;
  accounts: ReactNode;
}) {
  if (input.onboarding) return null;
  return (
    <>
      {input.unified ? null : input.legacy}
      {input.accounts}
      {input.unified ? input.notice : null}
    </>
  );
}

/**
 * The accounts list is owner-only and shows its own offline and loading states, so the one notice
 * it cannot show is the owner-only one, after this session loses owner access.
 */
function UnifiedNotice({ connected, canManage }: { connected: boolean; canManage: boolean }) {
  if (!connected || canManage) return null;
  return (
    <Text style={styles.muted} testID="direct-provider-owner-only">
      Only an owner of this computer can manage provider keys and setup.
    </Text>
  );
}

interface SourceStatusInput {
  connected: boolean;
  canManage: boolean;
  supported: boolean;
  error: string;
  listedServerId: string | null;
  serverId: string;
  loading: boolean;
  savedCount: number;
  cliStatus?: ProviderStatus;
}

function sourceStatus(input: SourceStatusInput): string {
  if (!input.connected) return "Computer offline";
  if (!input.canManage) return "Full Access required to view keys";
  if (!input.supported) return "Update this computer to manage keys";
  if (input.error && input.listedServerId !== input.serverId) return "Saved keys unavailable";
  if (input.loading || input.listedServerId !== input.serverId) return "Checking saved keys…";
  if (input.savedCount > 0)
    return `${input.savedCount} ${input.savedCount === 1 ? "key" : "keys"} saved on this computer`;
  if (input.cliStatus === "ready") return "Ready";
  if (input.cliStatus === "unavailable") return "Needs setup";
  return "Not checked yet";
}

interface DirectProviderConnectionsProps {
  serverId: string;
  /** Focus the existing key form for onboarding, without mounting Settings navigation. */
  initialProvider?: KeySetupAgent;
  /** Retire the saved profile before checking, including a save that finishes after close. */
  onKeySaved?: (entry: ProviderKeyEntry) => Promise<unknown>;
  onKeyReady?: (entry: ProviderKeyEntry, signal?: AbortSignal) => Promise<KeySetupOutcome>;
  onClose?: () => void;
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
}: DirectProviderConnectionsProps) {
  const isCompact = useIsCompactFormFactor();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "providerKeys");
  const nativeAccountProviders = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.providerNativeAccounts,
  );
  const supportsAccounts = useHostFeature(serverId, "providerCliAccounts");
  const supportsClaudeAccounts = useHostFeature(serverId, "providerClaudeAccounts");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const { entries: providers, refresh } = useProvidersSnapshot(serverId);
  const queryClient = useQueryClient();
  const { patchConfig } = useDaemonConfig(serverId);
  const [entries, setEntries] = useState<ProviderKeyEntry[]>([]);
  const [sources, setSources] = useState<NativeProvider[]>(["claude", "codex"]);
  const [supportsEdit, setSupportsEdit] = useState(false);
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
  const [compatible, setCompatible] = useState(false);
  const [setup, setSetup] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [provider, setProvider] = useState<NativeProvider | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [providerSearch, setProviderSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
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
          setSupportsEdit(result.sources !== undefined);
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
    setExpanded(null);
    setProvider(null);
    setPickerOpen(false);
    setProviderSearch("");
    setEditingId(null);
    setSupportsEdit(false);
    setName("");
    setKey("");
    setUnverified(false);
    const uncertain = pendingKeySave(serverId);
    setUnknownSave(uncertain);
    setCompatible(false);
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
    setUnverified(false);
    setLoading(false);
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load, serverId]);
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
  ]);
  const remove = useCallback(
    async (entry: ProviderKeyEntry) => {
      if (!canManage || !connected || !keyClient?.providerKeys || busy) return;
      const current = epoch.current;
      if (
        !(await confirmDialog({
          title: `Remove ${entry.name}?`,
          message: "This removes this saved provider key from this computer.",
          confirmLabel: "Remove key",
          destructive: true,
        }))
      )
        return;
      if (current !== epoch.current || currentServerId.current !== serverId) return;
      setBusy(true);
      try {
        const result = await keyClient.providerKeys({
          operation: "remove",
          catalogVersion: 2,
          id: entry.id,
        });
        if (current === epoch.current) {
          setEntries(
            result.entries.filter(
              (member): member is ProviderKeyEntry => member.kind !== "cli-account",
            ),
          );
          setListedServerId(serverId);
          if (result.diagnostic) setError(result.diagnostic);
          else await refresh();
        }
      } catch {
        if (current === epoch.current)
          setError("The key could not be removed. Refresh to check its state.");
      } finally {
        if (current === epoch.current) setBusy(false);
      }
    },
    [busy, canManage, connected, keyClient, refresh, serverId],
  );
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
        setForm(true);
        setFormServerId(serverId);
        return;
      }
      setProvider(selected);
      setName(entry?.name ?? "");
      setKey("");
      setError("");
      setEditingId(entry && supportsEdit ? entry.id : null);
      setPickerOpen(selected === null);
      setProviderSearch("");
      setForm(true);
      setFormServerId(serverId);
    },
    [serverId, supportsEdit, unknownSave],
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
  const cliRows = useMemo(
    () =>
      (providers ?? []).filter(
        (entry) =>
          !entry.provider.startsWith("direct-key-") &&
          !entry.provider.startsWith("cli-account-") &&
          // A routing list over saved connections, not an agent account to manage here.
          entry.provider !== LYRE_ROUTING_PROVIDER_ID,
      ),
    [providers],
  );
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
  const openCodeBuckets = useMemo(() => openCodeAccountBuckets(sources), [sources]);
  const openCodeSavedCount = useMemo(
    () =>
      openCodeBuckets.reduce(
        (count, bucket) => count + openCodeKeyEntries(entries, bucket).length,
        0,
      ),
    [entries, openCodeBuckets],
  );
  const rows = useMemo(
    () =>
      sourceOptions.filter(
        (source) =>
          source.agent !== "opencode" &&
          (source.id === "claude" ||
            source.id === "codex" ||
            entries.some((entry) => entry.provider === source.id)),
      ),
    [entries, sourceOptions],
  );
  const otherCliRows = useMemo(
    () =>
      groupLocalModelProviders(
        cliRows.filter((entry) => !rows.some((source) => source.id === entry.provider)),
        () => serverId,
      ),
    [cliRows, rows, serverId],
  );
  const hasOpenCodeCliRow = useMemo(
    () =>
      otherCliRows.some((group) => group.entries.some((entry) => entry.provider === "opencode")),
    [otherCliRows],
  );
  const closeCompatible = useCallback(() => setCompatible(false), []);
  const addKey = useCallback(() => openForm(null), [openForm]);
  const closeProviderSetup = useCallback(() => setSetup(null), []);
  const setupKey = entries.find((entry) => entry.id === setup);
  const authenticateSetupKey = useCallback(async () => {
    if (setupKey) await toggleKey(setupKey, true);
  }, [setupKey, toggleKey]);
  const manageProvider = useCallback((id: string) => {
    if (id.startsWith("local-")) setCompatible(true);
    else setSetup(id);
  }, []);
  const keyFormHeader = useMemo(() => {
    const bucket = provider ? openCodeBucketForSource(provider) : undefined;
    if (bucket)
      return { title: editingId ? `Edit ${bucket.label} account` : `Add ${bucket.label} account` };
    return { title: editingId ? "Edit provider key" : "Add provider key" };
  }, [editingId, provider]);
  const openCodeStatus =
    openCodeSavedCount === 0
      ? "No accounts saved"
      : `${openCodeSavedCount} ${openCodeSavedCount === 1 ? "account" : "accounts"} saved on this computer`;
  const accounts = useUnifiedAccounts({
    serverId,
    keys: entries,
    nativeAccountProviders,
    toggleKey,
    editKey,
    addKey,
  });
  const unified = accounts.unified;
  const legacySection = (
    <SettingsSection
      title="Providers & keys"
      info="Save an API key or set up an agent sign-in on this computer. A saved key is not a model availability check. Remote models from other computers are managed below."
      testID="direct-provider-connections"
    >
      <ConnectionControls
        connected={connected}
        canManage={canManage}
        supported={supported}
        isCompact={isCompact}
        addKey={addKey}
      />
      {loading ? <Text style={styles.muted}>Loading saved keys…</Text> : null}
      <View style={settingsStyles.card}>
        {rows.map(({ id, label, agent }, index) => {
          const saved =
            listedServerId === serverId ? entries.filter((entry) => entry.provider === id) : [];
          const cli = cliRows.find((entry) => entry.provider === id);
          const statusText = sourceStatus({
            connected,
            canManage,
            supported,
            error,
            listedServerId,
            serverId,
            loading,
            savedCount: saved.length,
            cliStatus: cli?.status,
          });
          const open = expanded === id;
          return (
            <View key={id} style={index > 0 ? settingsStyles.rowBorder : undefined}>
              <ProviderHeader
                id={id}
                label={`${label} API keys`}
                title={label}
                status={statusText}
                open={open}
                onExpand={setExpanded}
                iconProvider={id}
                serverId={serverId}
              />
              {open ? (
                <View style={styles.providerDetails}>
                  {accountProvider(
                    id,
                    agent,
                    canManage,
                    connected,
                    supportsAccounts,
                    supportsClaudeAccounts,
                    nativeAccountProviders,
                  ) ? (
                    <NativeAccounts
                      key={`${serverId}:${id}`}
                      serverId={serverId}
                      provider={
                        accountProvider(
                          id,
                          agent,
                          canManage,
                          connected,
                          supportsAccounts,
                          supportsClaudeAccounts,
                          nativeAccountProviders,
                        )!
                      }
                      expandedContract={!!nativeAccountProviders}
                    />
                  ) : null}
                  <Text style={styles.muted}>
                    Keys are saved on this computer.{" "}
                    {agent === "pi"
                      ? "Pi uses this source's models when installed."
                      : "Model availability is checked by the agent."}
                  </Text>
                  {saved.map((entry) => (
                    <SavedKeyRow
                      key={entry.id}
                      entry={entry}
                      busy={busy}
                      canManage={canManage && connected}
                      supported={supported}
                      supportsEdit={supportsEdit}
                      onToggle={toggleKey}
                      onEdit={editKey}
                      onRemove={remove}
                    />
                  ))}
                  {canManage && supported && connected ? (
                    <ProviderAction<NativeProvider>
                      size="sm"
                      variant="secondary"
                      id={id}
                      onAction={openForm}
                      testID={`direct-add-key-${id}`}
                    >
                      Add API key
                    </ProviderAction>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
        {openCodeBuckets.length > 0 && !hasOpenCodeCliRow ? (
          <View style={rows.length > 0 ? settingsStyles.rowBorder : undefined}>
            <ProviderHeader
              id="opencode-accounts"
              label="OpenCode accounts"
              title="OpenCode"
              status={openCodeStatus}
              open={expanded === "opencode-accounts"}
              onExpand={setExpanded}
              iconProvider="opencode"
              serverId={serverId}
            />
            {expanded === "opencode-accounts" ? (
              <View style={styles.providerDetails}>
                <OpenCodeAccounts
                  entries={entries}
                  sources={sources}
                  canManage={canManage && connected}
                  busy={busy}
                  supported={supported}
                  supportsEdit={supportsEdit}
                  onAdd={(bucket) => openForm(bucket.keySource)}
                  onEdit={editKey}
                  onRemove={remove}
                  onToggle={toggleKey}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        {otherCliRows.map((group, index) => {
          const entry = group.entries[0]!;
          const open = expanded === group.id;
          const local = entry.provider.startsWith("local-");
          return (
            <View
              key={group.id}
              style={rows.length > 0 || index > 0 ? settingsStyles.rowBorder : undefined}
            >
              <ProviderHeader
                id={group.id}
                label={`${entry.label ?? entry.provider} account`}
                title={`${entry.label ?? entry.provider}${local ? " (computer)" : ""}`}
                status={reportedModelStatus(group)}
                open={open}
                onExpand={setExpanded}
                iconProvider={entry.provider}
                serverId={serverId}
                local={local}
              />
              {open ? (
                <View style={styles.providerDetails}>
                  <Text style={styles.muted}>{agentRowHint(local)}</Text>
                  {entry.provider === "opencode" && openCodeBuckets.length > 0 ? (
                    <OpenCodeAccounts
                      entries={entries}
                      sources={sources}
                      canManage={canManage && connected}
                      busy={busy}
                      supported={supported}
                      supportsEdit={supportsEdit}
                      onAdd={(bucket) => openForm(bucket.keySource)}
                      onEdit={editKey}
                      onRemove={remove}
                      onToggle={toggleKey}
                    />
                  ) : null}
                  {local && group.entries.length > 1
                    ? group.entries
                        .flatMap((member) => member.models ?? [])
                        .map((model) => (
                          <View key={`${model.provider}:${model.id}`} style={styles.keyRow}>
                            <Text style={[settingsStyles.rowTitle, styles.modelLabel]}>
                              {model.label ?? model.id}
                            </Text>
                          </View>
                        ))
                    : null}
                  {showExpandedNativeAccounts(
                    entry.provider,
                    canManage,
                    connected,
                    nativeAccountProviders,
                  ) ? (
                    <NativeAccounts
                      serverId={serverId}
                      provider={entry.provider}
                      expandedContract
                    />
                  ) : null}
                  {local && canManage && connected ? (
                    <ProviderAction
                      size="sm"
                      variant="secondary"
                      id={entry.provider}
                      onAction={manageProvider}
                    >
                      Manage endpoint
                    </ProviderAction>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </SettingsSection>
  );
  return (
    <>
      {orderConnections({
        onboarding: !!initialProvider,
        unified,
        legacy: legacySection,
        notice: <UnifiedNotice connected={connected} canManage={canManage} />,
        accounts: <CredentialPoolSection serverId={serverId} screen={accounts.screen(error)} />,
      })}
      {accounts.sheets}
      {form && formServerId === serverId ? (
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
            canSave={canSaveKey({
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
            })}
            onPickerToggle={togglePicker}
            onSearch={setProviderSearch}
            onSource={chooseSource}
            onName={setName}
            onKey={setKey}
            onSave={save}
            onCancel={resetForm}
          />
        </AdaptiveModalSheet>
      ) : null}
      {compatible ? <LocalModelsSheet serverId={serverId} onClose={closeCompatible} /> : null}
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

const styles = StyleSheet.create((theme) => ({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  compactActions: { flexWrap: "nowrap" },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  providerRow: { minHeight: 72 },
  rowActive: { backgroundColor: theme.colors.interactionHighlight },
  providerIdentity: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    flex: 1,
    minWidth: 0,
  },
  providerIcon: { width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  providerText: { flex: 1, minWidth: 0 },
  modelLabel: { flexShrink: 1, minWidth: 0 },
  chevronOpen: { transform: [{ rotate: "90deg" }] },
  providerDetails: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
    gap: theme.spacing[3],
  },
  keyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  keyActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
  },
}));

function accountProvider(
  provider: string,
  agent: string,
  canManage: boolean,
  connected: boolean,
  codexSupported: boolean,
  claudeSupported: boolean,
  supportedProviders: readonly string[] | undefined,
): NativeAccountProvider | null {
  if (!canManage || !connected) return null;
  if (provider === "codex" && codexSupported) return "codex";
  if (provider === "claude" && claudeSupported) return "claude";
  if (isNativeAccountProvider(agent) && supportedProviders?.includes(agent)) return agent;
  return null;
}

function showExpandedNativeAccounts(
  provider: string,
  canManage: boolean,
  connected: boolean,
  supportedProviders: readonly string[] | undefined,
): provider is "codex" | "claude" {
  return (
    canManage &&
    connected &&
    isNativeAccountProvider(provider) &&
    supportedProviders?.includes(provider) === true
  );
}
