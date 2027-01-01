import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { PoolEntrySummary, ProviderPoolInput } from "@getpaseo/protocol/credential-pool";
import { Button } from "@/components/ui/button";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { AddAccountSheet, type PoolAddFlows } from "./add-account-sheet";
import { AdoptRow, KeychainRow } from "./external-rows";
import { groupEntries, moveTarget, providerTitle, removalMessageKey } from "./model";
import {
  createPoolController,
  type PoolClient,
  type PoolController,
  type PoolRunResult,
} from "./pool-controller";
import { PoolRow, type PoolConnectionActions, type RowAction } from "./pool-row";
import { RotationRow, type PoolStrategy } from "./rotation-row";

export interface CredentialPoolSectionProps {
  serverId: string;
  /** The saved-connection flows. With them, this list is the one list of accounts and keys. */
  screen?: {
    connections: PoolConnectionActions;
    flows: PoolAddFlows;
    /** Changes after the screen edits a saved connection, so the list reloads. */
    revision: unknown;
    /**
     * Told which saved connections are account rows, so they are not listed a second time, and
     * whether this computer can add sign-ins as provider copies. Must keep its identity.
     */
    onListed?(connectionIds: readonly string[], replacesAccounts: boolean): void;
    /** A failure from one of the screen's flows. */
    notice?: string;
    /** Shown once above the first provider, such as the caution about using several accounts. */
    header?: ReactNode;
    /** Shown under a provider's accounts, such as a link to that provider's terms. */
    groupFooter?(provider: string): ReactNode;
  };
}

/**
 * Settings > AI & agents > Connections > Accounts and keys, the only view of that tab. The list
 * needs `server_info.features.credentialPool`; until it can be shown, the section says why. The
 * body is keyed by host so a retained panel can never show or send another host's pool.
 */
export function CredentialPoolSection({ serverId, screen }: CredentialPoolSectionProps) {
  const supported = useHostFeature(serverId, "credentialPool");
  const connected = useHostRuntimeIsConnected(serverId);
  const hostKnown = useSessionStore((state) => !!state.sessions[serverId]?.serverInfo);
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const ownerOnly = connected && hostKnown && !canManage;
  if (supported && !ownerOnly) {
    return <CredentialPoolHost key={serverId} serverId={serverId} screen={screen} />;
  }
  return <UnavailablePool connected={connected} hostKnown={hostKnown} ownerOnly={ownerOnly} />;
}

/** The section before, or instead of, the list. */
function UnavailablePool({
  connected,
  hostKnown,
  ownerOnly,
}: {
  connected: boolean;
  hostKnown: boolean;
  ownerOnly: boolean;
}) {
  const { t } = useTranslation();
  let body;
  if (!connected) {
    body = (
      <Message title={t("credentialPool.offlineTitle")} body={t("credentialPool.offlineBody")} />
    );
  } else {
    let key = "credentialPool.loading";
    if (ownerOnly) key = "credentialPool.ownerOnly";
    else if (hostKnown) key = "credentialPool.updateHost";
    body = <Text style={styles.muted}>{t(key)}</Text>;
  }
  return (
    <SettingsSection
      title={t("credentialPool.title")}
      info={t("credentialPool.info")}
      testID="credential-pool-section"
    >
      {body}
    </SettingsSection>
  );
}

function usePoolState(controller: PoolController) {
  return useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
}

function CredentialPoolHost({ serverId, screen }: CredentialPoolSectionProps) {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const connected = useHostRuntimeIsConnected(serverId);
  const daemon = useHostRuntimeClient(serverId);
  const daemonRef = useRef(daemon);
  daemonRef.current = daemon;
  const [controller] = useState(() =>
    createPoolController({
      // Read the connection per call, so a reconnect needs no new controller.
      client: {
        providerPool: (input) => {
          const active = daemonRef.current as unknown as PoolClient | null;
          if (!active) return Promise.reject(new Error("offline"));
          return active.providerPool(input);
        },
      },
    }),
  );
  useEffect(() => () => controller.close(), [controller]);

  // Load when first visible and connected, and again after a failed load. Hidden panels never poll.
  const state = usePoolState(controller);
  const started = useRef(false);
  useEffect(() => {
    if (!visible || !connected) return;
    if (!started.current || controller.getState().load === "error") {
      started.current = true;
      void controller.load();
    }
  }, [connected, controller, visible]);

  // The effect above owns first load and retry; this one only follows the screen's own changes.
  const revision = screen?.revision;
  const seenRevision = useRef(revision);
  useEffect(() => {
    if (seenRevision.current === revision || !visible || !connected) return;
    seenRevision.current = revision;
    if (started.current) void controller.load();
  }, [connected, controller, revision, visible]);
  // A computer that does not describe its connections cannot manage them from this list.
  const outdated = !!screen && !!state.snapshot && !state.snapshot.describesConnections;

  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = useCallback(() => setAdding(true), []);
  const close = useCallback(() => setAdding(false), []);

  /** Runs a row-level request and shows a failure or a server diagnostic under the list. */
  const act = useCallback(
    async (input: ProviderPoolInput): Promise<PoolRunResult | null> => {
      setError(null);
      const result = await controller.run(input);
      if (!result.ok) setError(result.busy ? null : result.error);
      else if (result.payload.diagnostic) setError(result.payload.diagnostic);
      return result;
    },
    [controller],
  );

  const snapshot = state.snapshot;
  const onListed = screen?.onListed;
  useEffect(() => {
    if (!snapshot) return;
    const ids = snapshot.entries.flatMap((entry) => entry.connection?.id ?? []);
    onListed?.(ids, snapshot.replacesAccounts === true);
  }, [onListed, snapshot]);
  const connections = screen?.connections;
  const onAction = useCallback(
    async (entry: PoolEntrySummary, action: RowAction) => {
      const list = (controller.getState().snapshot?.entries ?? []).filter(
        (item) => item.provider === entry.provider,
      );
      const index = list.findIndex((item) => item.id === entry.id);
      if (action === "up" || action === "down") {
        const position = moveTarget(index, list.length, action);
        if (position === null) return;
        await act({ operation: "move", provider: entry.provider, id: entry.id, position });
      } else if (action === "refresh") {
        await act({ operation: "refresh", provider: entry.provider, id: entry.id });
      } else if (action === "reset") {
        await act({ operation: "reset", provider: entry.provider, id: entry.id });
      } else {
        const confirmed = await confirmDialog({
          title: t("credentialPool.remove.title", { label: entry.label }),
          message: t(removalMessageKey(entry), {
            label: entry.label,
            provider: providerTitle(entry.provider),
          }),
          confirmLabel: t("credentialPool.remove.confirm"),
          destructive: true,
        });
        if (!confirmed) return;
        if (entry.connection) await connections?.removing?.(entry.connection);
        await act({ operation: "remove", provider: entry.provider, id: entry.id });
      }
    },
    [act, connections, controller, t],
  );
  const onStrategy = useCallback(
    (provider: string, strategy: PoolStrategy) => {
      void act({ operation: "set-strategy", provider, strategy });
    },
    [act],
  );
  const retry = useCallback(() => void controller.load(), [controller]);

  const addButton = useMemo(
    () =>
      connected && snapshot && !outdated ? (
        <Button
          size="sm"
          variant="default"
          onPress={open}
          accessibilityLabel={t("credentialPool.add")}
          testID="credential-pool-add"
        >
          {t("credentialPool.add")}
        </Button>
      ) : undefined,
    [connected, open, outdated, snapshot, t],
  );

  return (
    <>
      <SettingsSection
        title={t("credentialPool.title")}
        info={t("credentialPool.info")}
        testID="credential-pool-section"
        trailing={addButton}
      >
        {outdated ? (
          <Text style={styles.muted}>{t("credentialPool.updateHost")}</Text>
        ) : (
          <PoolBody
            connected={connected}
            state={state}
            error={error ?? screen?.notice ?? null}
            connections={screen?.connections}
            header={screen?.header}
            groupFooter={screen?.groupFooter}
            onRetry={retry}
            onAction={onAction}
            onStrategy={onStrategy}
            act={act}
          />
        )}
      </SettingsSection>
      {adding && snapshot ? (
        <AddAccountSheet
          controller={controller}
          entries={snapshot.entries}
          flows={screen?.flows}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function Message({ title, body, retry }: { title: string; body?: string; retry?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.state}>
      <Text style={settingsStyles.rowTitle} accessibilityRole="header">
        {title}
      </Text>
      {body ? <Text style={styles.muted}>{body}</Text> : null}
      {retry ? <Button onPress={retry}>{t("credentialPool.retry")}</Button> : null}
    </View>
  );
}

interface PoolBodyProps {
  header?: ReactNode;
  groupFooter?: (provider: string) => ReactNode;
  connections?: PoolConnectionActions;
  connected: boolean;
  state: ReturnType<typeof usePoolState>;
  error: string | null;
  onRetry: () => void;
  onAction: (entry: PoolEntrySummary, action: RowAction) => void;
  onStrategy: (provider: string, strategy: PoolStrategy) => void;
  act: (input: ProviderPoolInput) => Promise<PoolRunResult | null>;
}

function PoolBody({
  header,
  groupFooter,
  connections,
  connected,
  state,
  error,
  onRetry,
  onAction,
  onStrategy,
  act,
}: PoolBodyProps) {
  const { t } = useTranslation();
  const { snapshot } = state;
  if (!snapshot) {
    if (state.load === "error") {
      return (
        <Message
          title={t("credentialPool.loadError")}
          body={connected ? (state.loadError ?? undefined) : t("credentialPool.offlineBody")}
          retry={onRetry}
        />
      );
    }
    if (!connected) {
      return (
        <Message title={t("credentialPool.offlineTitle")} body={t("credentialPool.offlineBody")} />
      );
    }
    return <Text style={styles.muted}>{t("credentialPool.loading")}</Text>;
  }
  const groups = groupEntries(snapshot.entries);
  const busy = state.pending || !connected;
  return (
    <View style={styles.stack}>
      {!connected ? <Text style={styles.muted}>{t("credentialPool.offlineBody")}</Text> : null}
      {groups.length === 0 ? (
        <Message title={t("credentialPool.emptyTitle")} body={t("credentialPool.emptyBody")} />
      ) : (
        <>
          {header}
          {groups.map((group) => (
            <View
              key={group.provider}
              style={styles.group}
              testID={`credential-pool-group-${group.provider}`}
            >
              <Text style={styles.groupTitle} accessibilityRole="header">
                {group.title}
              </Text>
              <View style={settingsStyles.card}>
                {group.entries.map((entry, index) => (
                  <View key={entry.id} style={index > 0 ? settingsStyles.rowBorder : undefined}>
                    <PoolRow
                      entry={entry}
                      all={snapshot.entries}
                      index={index}
                      count={group.entries.length}
                      disabled={busy}
                      connections={connections}
                      onAction={onAction}
                    />
                  </View>
                ))}
                {group.entries.length >= 2 ? (
                  <RotationRow
                    provider={group.provider}
                    title={group.title}
                    strategy={snapshot.strategies[group.provider] ?? "fill_first"}
                    disabled={busy}
                    onChange={onStrategy}
                  />
                ) : null}
              </View>
              {groupFooter?.(group.provider)}
            </View>
          ))}
        </>
      )}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View style={settingsStyles.card}>
        <AdoptRow
          enabled={snapshot.adoptExternalLogins}
          keychainCopy={snapshot.keychainCopy}
          disabled={busy}
          run={act}
        />
        {snapshot.adoptExternalLogins && snapshot.keychainCopy ? (
          <KeychainRow keychainCopy={snapshot.keychainCopy} disabled={busy} run={act} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[4] },
  group: { gap: theme.spacing[2] },
  groupTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginLeft: theme.spacing[1],
  },
  state: { gap: theme.spacing[2], alignItems: "flex-start", paddingVertical: theme.spacing[3] },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
