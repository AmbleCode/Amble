import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  NATIVE_ACCOUNT_LABELS,
  requiresNativeAccountService,
  type NativeAccountProvider,
} from "@getpaseo/protocol/native-cli-accounts";
import { SelectField } from "@/components/ui/select-field";
import type { ProviderKeyEntry, ProviderKeysInput } from "@getpaseo/protocol/provider-keys";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { ProviderSetupSheet } from "@/features/providers/provider-setup";
import { useRemoteSignIn } from "@/features/providers/provider-setup/use-remote-sign-in";
import { settingsStyles } from "@/styles/settings";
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

/**
 * Adds a CLI sign-in account; the saved ones are rows in the Accounts and keys list. Mounted only
 * for the selected computer's owner.
 */
export function NativeAccounts({
  serverId,
  provider,
}: {
  serverId: string;
  provider: NativeAccountProvider;
}) {
  const label = NATIVE_ACCOUNT_LABELS[provider];
  const client = useHostRuntimeClient(serverId);
  const remoteSignIn = useRemoteSignIn(serverId);
  const { refresh } = useProvidersSnapshot(serverId);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState(false);
  const [setup, setSetup] = useState<ProviderKeyEntry | null>(null);
  const [error, setError] = useState("");
  const active = useRef(true);
  const generation = useRef(0);
  const setupGeneration = useRef(0);
  const openSetup = useCallback((entry: ProviderKeyEntry | null) => {
    setupGeneration.current++;
    setSetup(entry);
  }, []);
  useEffect(() => {
    active.current = true;
    const lifecycleVersion = ++generation.current;
    setLoaded(false);
    setError("");
    setForm(false);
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
      await client.providerKeys({ operation: "list-accounts", catalogVersion: 3 });
      if (isCurrent()) {
        setLoaded(true);
        setError("");
      }
    } catch {
      if (isCurrent())
        setError(
          `${label} accounts are unavailable. Retry after reconnecting. (PROVIDER_ACCOUNT_LIST_FAILED)`,
        );
    }
  }, [client, label]);
  useEffect(() => {
    void load();
  }, [load]);
  const ready = useCallback(async () => {
    if (!client || !setup) return;
    const version = generation.current;
    const setupVersion = setupGeneration.current;
    const isCurrent = () =>
      active.current && generation.current === version && setupGeneration.current === setupVersion;
    const result = await client.providerKeys({ operation: "verify-account", id: setup.id });
    if (!isCurrent()) return;
    if (result.diagnostic) throw new Error("PROVIDER_ACCOUNT_SAVE_FAILED");
    await refresh([setup.id]);
    if (isCurrent()) await load();
  }, [client, setup, refresh, load]);
  const add = useCallback(() => setForm(true), []);
  const retry = useCallback(() => {
    void load();
  }, [load]);
  const closeForm = useCallback(() => setForm(false), []);
  const closeSetup = useCallback(() => openSetup(null), [openSetup]);
  const loadServices = useCallback(
    async () => (await client!.setupProvider(provider, "check")).accountServices ?? [],
    [client, provider],
  );
  const save = useCallback((input: ProviderKeysInput) => client!.providerKeys(input), [client]);
  const saved = useCallback(
    (entry: ProviderKeyEntry) => {
      setForm(false);
      void load();
      openSetup(entry);
    },
    [load, openSetup],
  );
  return (
    <View style={styles.section} testID={`${provider}-cli-accounts`}>
      <Text style={settingsStyles.rowTitle}>{label} sign-in accounts</Text>
      {loaded ? null : <Text style={settingsStyles.rowHint}>Loading accounts…</Text>}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
          {error}
        </Text>
      ) : null}
      <MultiAccountNotice provider={provider} />
      <View style={styles.actions}>
        <Button size="sm" variant="secondary" disabled={!loaded} onPress={add}>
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
          chooseSignInMethod
          remoteSignIn={remoteSignIn}
          onAuthenticated={ready}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
