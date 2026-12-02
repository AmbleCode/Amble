import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { KeyRound, Pencil, Power, Trash2 } from "lucide-react-native";
import {
  NATIVE_ACCOUNT_LABELS,
  requiresNativeAccountService,
  type NativeAccountProvider,
} from "@getpaseo/protocol/native-cli-accounts";
import { SelectField } from "@/components/ui/select-field";
import type { ProviderKeyEntry, ProviderKeysInput } from "@getpaseo/protocol/provider-keys";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useProvidersSnapshot, fetchProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useQueryClient } from "@tanstack/react-query";
import { ProviderSetupSheet } from "@/features/providers/provider-setup";
import { confirmDialog } from "@/utils/confirm-dialog";
import { settingsStyles } from "@/styles/settings";
import { verifySavedProviderKey } from "./verify-key";
import { openNativeAccountForm } from "./account-form";
import { MultiAccountNotice } from "./multi-account-notice";

const ACCOUNT_SNAP_POINTS = ["50%"];

export function AccountForm({
  entry,
  save,
  onSaved,
  onClose,
  provider = "codex",
  loadServices,
}: Parameters<typeof openNativeAccountForm>[0] & { onClose: () => void }) {
  const [model] = useState(() =>
    openNativeAccountForm({ entry, save, onSaved, provider, loadServices }),
  );
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const compact = useIsCompactFormFactor();
  const label = NATIVE_ACCOUNT_LABELS[provider];
  const saveLabel = entry ? "Save name" : "Save and sign in";
  const header = useMemo(
    () => ({ title: entry ? `Rename ${label} account` : `Add ${label} account` }),
    [entry, label],
  );
  const selectedServiceDisplay = useMemo(
    () => (state.service ? { label: state.serviceLabel } : null),
    [state.service, state.serviceLabel],
  );
  const submit = useCallback(() => {
    void model.submit();
  }, [model]);
  useEffect(() => {
    void model.loadServices();
    return () => model.close();
  }, [model]);
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={520}
      snapPoints={ACCOUNT_SNAP_POINTS}
      testID={`${provider}-account-form`}
    >
      <Field label="Account name" error={state.error || undefined}>
        <FormTextInput
          initialValue={entry?.name ?? ""}
          onChangeText={model.setName}
          editable={!state.busy}
          size={compact ? "md" : "sm"}
          accessibilityLabel={`${label} account name`}
          placeholder="Work or Personal"
        />
      </Field>
      {!entry && requiresNativeAccountService(provider) ? (
        <SelectField
          label="Model service"
          value={state.service || null}
          selectedDisplay={selectedServiceDisplay}
          options={state.services.map((service) => ({ ...service, value: service.id }))}
          onChange={model.setService}
          placeholder="Choose a service"
          emptyText="No supported native sign-in services"
          loading={state.servicesLoading}
          disabled={state.busy}
          size={compact ? "md" : "sm"}
        />
      ) : null}
      <View style={styles.actions}>
        <Button variant="default" disabled={state.busy || !state.name.trim()} onPress={submit}>
          {state.busy ? "Saving…" : saveLabel}
        </Button>
        <Button variant="ghost" onPress={onClose}>
          Cancel
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}

function AccountAction({
  label,
  icon,
  busy,
  onPress,
}: {
  label: string;
  icon: ComponentProps<typeof Button>["leftIcon"];
  busy: boolean;
  onPress: () => void;
}) {
  const compact = useIsCompactFormFactor();
  return (
    <Tooltip>
      <TooltipTrigger asChild disabled={busy}>
        <Button
          size={compact ? "md" : "sm"}
          variant="ghost"
          style={compact ? styles.compactAccountAction : styles.accountAction}
          leftIcon={icon}
          accessibilityLabel={label}
          disabled={busy}
          onPress={onPress}
        />
      </TooltipTrigger>
      <TooltipContent testID="native-account-action-tooltip">
        <Text style={[settingsStyles.rowHint, styles.inlineHint]}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

function AccountRow({
  entry,
  provider,
  busy,
  onSetup,
  onRename,
  mutate,
}: {
  entry: ProviderKeyEntry;
  provider: string;
  busy: boolean;
  onSetup: (entry: ProviderKeyEntry) => void;
  onRename: (entry: ProviderKeyEntry) => void;
  mutate: (entry: ProviderKeyEntry, remove: boolean) => Promise<void>;
}) {
  const setup = useCallback(() => onSetup(entry), [onSetup, entry]);
  const rename = useCallback(() => onRename(entry), [onRename, entry]);
  const disable = useCallback(() => {
    void mutate(entry, false);
  }, [mutate, entry]);
  const remove = useCallback(() => {
    void mutate(entry, true);
  }, [mutate, entry]);
  return (
    <View style={styles.accountRow} testID={`${provider}-account-${entry.id}`}>
      <View style={styles.accountIdentity}>
        <Text style={[settingsStyles.rowTitle, styles.accountName]}>{entry.name}</Text>
        <Text style={[settingsStyles.rowHint, styles.inlineHint]}>
          {entry.enabled ? "Enabled" : "Inactive · Sign in to enable"}
        </Text>
        {entry.kind === "cli-account" && entry.copiedLogin ? (
          <Text style={[settingsStyles.rowHint, styles.inlineHint]}>
            Copied from another computer and stored as a plain file here. It still works. Remove it
            and sign in on this computer instead.
          </Text>
        ) : null}
      </View>
      <View style={styles.accountActions}>
        <AccountAction
          label={entry.enabled ? "Manage sign-in" : "Sign in and enable"}
          icon={KeyRound}
          busy={busy}
          onPress={setup}
        />
        {entry.enabled ? (
          <AccountAction label="Disable" icon={Power} busy={busy} onPress={disable} />
        ) : null}
        <AccountAction label="Rename" icon={Pencil} busy={busy} onPress={rename} />
        <AccountAction label="Remove" icon={Trash2} busy={busy} onPress={remove} />
      </View>
    </View>
  );
}

/** Mounted only for the selected computer's owner and supported account contract. */
export function NativeAccounts({
  serverId,
  provider = "codex",
  expandedContract = false,
  addOnly = false,
}: {
  serverId: string;
  provider?: NativeAccountProvider;
  expandedContract?: boolean;
  /** The accounts are listed elsewhere; offer only adding one. */
  addOnly?: boolean;
}) {
  const label = NATIVE_ACCOUNT_LABELS[provider];
  const client = useHostRuntimeClient(serverId);
  const { refresh } = useProvidersSnapshot(serverId);
  const { patchConfig } = useDaemonConfig(serverId);
  const queryClient = useQueryClient();
  const [accounts, setAccounts] = useState<ProviderKeyEntry[] | null>(null);
  const [form, setForm] = useState<ProviderKeyEntry | "new" | null>(null);
  const [setup, setSetup] = useState<ProviderKeyEntry | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const generation = useRef(0);
  const pending = useRef(false);
  const setupGeneration = useRef(0);
  const openSetup = useCallback((entry: ProviderKeyEntry | null) => {
    setupGeneration.current++;
    setSetup(entry);
  }, []);
  useEffect(() => {
    active.current = true;
    const lifecycleVersion = ++generation.current;
    pending.current = false;
    setAccounts(null);
    setBusy(false);
    setError("");
    setForm(null);
    setSetup(null);
    return () => {
      active.current = false;
      generation.current = lifecycleVersion + 1;
    };
  }, [client, provider, label]);
  const load = useCallback(async () => {
    if (!client) return;
    const version = generation.current;
    const isCurrent = () => active.current && generation.current === version;
    try {
      const result = await client.providerKeys({
        operation: "list-accounts",
        ...(expandedContract ? { catalogVersion: 3 as const } : {}),
      });
      if (isCurrent()) {
        setAccounts(
          result.entries.filter(
            (entry) => entry.kind === "cli-account" && entry.provider === provider,
          ),
        );
        setError("");
      }
    } catch {
      if (isCurrent())
        setError(
          `${label} accounts are unavailable. Retry after reconnecting. (PROVIDER_ACCOUNT_LIST_FAILED)`,
        );
    }
  }, [client, provider, label, expandedContract]);
  useEffect(() => {
    void load();
  }, [load]);
  const ready = useCallback(async () => {
    if (!client || !setup) return;
    const version = generation.current;
    const setupVersion = setupGeneration.current;
    const isCurrent = () =>
      active.current && generation.current === version && setupGeneration.current === setupVersion;
    if (expandedContract) {
      const result = await client.providerKeys({ operation: "verify-account", id: setup.id });
      if (!isCurrent()) return;
      if (result.diagnostic) throw new Error("PROVIDER_ACCOUNT_SAVE_FAILED");
      await refresh([setup.id]);
      if (isCurrent()) await load();
      return;
    }
    await verifySavedProviderKey(setup, {
      checkProvider: (id) => client.setupProvider(id, "check"),
      enableProvider: (id) => patchConfig({ providers: { [id]: { enabled: true } } }),
      disableProvider: (id) => patchConfig({ providers: { [id]: { enabled: false } } }),
      refreshProviders: async (ids) => {
        await refresh(ids);
        const snapshot = await fetchProvidersSnapshot({ client, queryClient, serverId, cwd: null });
        return snapshot.entries.map((entry) => ({
          provider: entry.provider,
          status: entry.enabled ? entry.status : "disabled",
          modelCount: entry.models?.length ?? 0,
        }));
      },
      isCurrent,
    });
    if (isCurrent()) await load();
  }, [client, setup, patchConfig, refresh, queryClient, serverId, load, expandedContract]);
  const mutate = useCallback(
    async (entry: ProviderKeyEntry, remove: boolean) => {
      if (!client || pending.current) return;
      const version = generation.current;
      const isCurrent = () => active.current && generation.current === version;
      if (
        remove &&
        !(await confirmDialog({
          title: `Remove ${label} account?`,
          message:
            "Remove this connection from Amble. Its native login and conversation files stay on this computer.",
          confirmLabel: "Remove",
          destructive: true,
        }))
      )
        return;
      if (!isCurrent() || pending.current) return;
      pending.current = true;
      setBusy(true);
      setError("");
      try {
        if (remove) {
          const result = await client.providerKeys({ operation: "remove-account", id: entry.id });
          if (result.diagnostic?.startsWith("PROVIDER_ACCOUNT_IN_USE:")) {
            if (isCurrent())
              setError(
                `Switch conversations using this account to another ${label} account before removing it. (PROVIDER_ACCOUNT_IN_USE)`,
              );
            return;
          }
          if (result.diagnostic) throw new Error("PROVIDER_ACCOUNT_REMOVE_FAILED");
        } else await patchConfig({ providers: { [entry.id]: { enabled: false } } });
        if (!isCurrent()) return;
        await refresh(remove ? undefined : [entry.id]);
        if (!isCurrent()) return;
        await load();
      } catch {
        if (isCurrent())
          setError(
            "The account could not be changed. Refresh and retry. (PROVIDER_ACCOUNT_UPDATE_FAILED)",
          );
      } finally {
        if (isCurrent()) {
          pending.current = false;
          setBusy(false);
        }
      }
    },
    [client, label, patchConfig, refresh, load],
  );
  const add = useCallback(() => setForm("new"), []);
  const retry = useCallback(() => {
    void load();
  }, [load]);
  const closeForm = useCallback(() => setForm(null), []);
  const closeSetup = useCallback(() => openSetup(null), [openSetup]);
  const loadServices = useCallback(
    async () => (await client!.setupProvider(provider, "check")).accountServices ?? [],
    [client, provider],
  );
  const save = useCallback((input: ProviderKeysInput) => client!.providerKeys(input), [client]);
  const saved = useCallback(
    (entry: ProviderKeyEntry) => {
      setForm(null);
      void load();
      if (form === "new") openSetup(entry);
    },
    [load, form, openSetup],
  );
  return (
    <View style={styles.section} testID={`${provider}-cli-accounts`}>
      <Text style={settingsStyles.rowTitle}>{label} sign-in accounts</Text>
      {accounts === null ? <Text style={settingsStyles.rowHint}>Loading accounts…</Text> : null}
      {(addOnly ? null : accounts)?.map((entry) => (
        <AccountRow
          key={entry.id}
          entry={entry}
          provider={provider}
          busy={busy}
          onSetup={openSetup}
          onRename={setForm}
          mutate={mutate}
        />
      ))}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
          {error}
        </Text>
      ) : null}
      <MultiAccountNotice provider={provider} />
      <View style={styles.actions}>
        <Button size="sm" variant="secondary" disabled={busy || accounts === null} onPress={add}>
          Add {label} account
        </Button>
        {error ? (
          <Button size="sm" variant="ghost" onPress={retry}>
            Retry
          </Button>
        ) : null}
      </View>
      <Text style={settingsStyles.rowHint}>
        Sign in on this computer. Each computer keeps its own {label} login; it is not copied
        between computers.
      </Text>
      {form && client ? (
        <AccountForm
          provider={provider}
          loadServices={loadServices}
          key={form === "new" ? "new" : form.id}
          entry={form === "new" ? undefined : form}
          save={save}
          onClose={closeForm}
          onSaved={saved}
        />
      ) : null}
      {setup ? (
        <ProviderSetupSheet
          serverId={serverId}
          provider={setup.id}
          installationProvider={provider}
          onClose={closeSetup}
          onAuthenticated={ready}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  accountRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  accountIdentity: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "50%",
    minWidth: 0,
    gap: theme.spacing[2],
  },
  accountName: { flexShrink: 1 },
  inlineHint: { marginTop: 0 },
  accountActions: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: "auto",
    gap: theme.spacing[1],
  },
  accountAction: { width: CONTROL_HEIGHTS.sm, paddingHorizontal: 0 },
  compactAccountAction: { width: CONTROL_HEIGHTS.md, paddingHorizontal: 0 },
}));
