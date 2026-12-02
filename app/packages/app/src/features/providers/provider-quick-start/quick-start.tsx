import { useCallback, useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { ProviderSetupSheet } from "@/features/providers/provider-setup";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { connectAiModelState, missingFreeStarter, providerQuickStartState } from "./model";
import { ProviderQuickStartContent } from "./surface";
import { selectFreeOpenCodeModel } from "./model";

function noop() {}

interface ProviderQuickStartProps {
  serverId: string;
  cwd?: string | null;
  onSelect: (provider: string, modelId: string) => void;
  hasModels?: boolean;
  loadingModels?: boolean;
  onConnect?: () => void;
}

export function ProviderQuickStart(props: ProviderQuickStartProps) {
  const { serverId, cwd, onConnect } = props;
  const connected = useHostRuntimeIsConnected(serverId);
  const connect = useCallback(() => {
    onConnect?.();
    router.push(buildSettingsHostSectionRoute(serverId, "ai"));
  }, [serverId, onConnect]);
  return connected ? (
    <QuickStartSession key={`${serverId}/${cwd}`} {...props} onConnect={connect} />
  ) : (
    <ProviderQuickStartContent
      unavailable={false}
      connectionState="offline"
      canSetUp={false}
      busy={false}
      error=""
      onSetUp={noop}
      onConnect={connect}
    />
  );
}

function QuickStartSession({
  serverId,
  cwd,
  onSelect,
  hasModels = false,
  loadingModels = false,
  onConnect,
}: ProviderQuickStartProps & { onConnect: () => void }) {
  const {
    entries,
    isLoading,
    error: snapshotError,
    refresh,
    isRefreshing,
  } = useProvidersSnapshot(serverId, { cwd });
  const client = useHostRuntimeClient(serverId);
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const installationSupported = useHostFeature(serverId, "providerInstallation");
  const [setupOpen, setSetupOpen] = useState(false);
  const [starterRequested, setStarterRequested] = useState(false);
  const [selectionPending, setSelectionPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  const authorized = useRef(canManage);
  authorized.current = canManage;
  const pending = useRef(false);
  const setupRevision = useRef(0);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!canManage) {
      setupRevision.current++;
      setSetupOpen(false);
      setSelectionPending(false);
    }
  }, [canManage]);
  const opencode = entries?.find((entry) => entry.provider === "opencode");
  const state = providerQuickStartState(entries);
  const connectionState = connectAiModelState(
    entries,
    hasModels,
    loadingModels || isLoading,
    snapshotError,
  );
  const canSetUp =
    canManage && installationSupported && !!opencode && !!client && connectionState === "empty";
  const close = useCallback(() => {
    setupRevision.current++;
    setSetupOpen(false);
  }, []);
  const ready = useCallback(async () => {
    const revision = setupRevision.current;
    await refresh(["opencode"]);
    if (active.current && revision === setupRevision.current) setSelectionPending(true);
  }, [refresh]);
  useEffect(() => {
    if (!selectionPending || isRefreshing || state === "pending") return;
    setSelectionPending(false);
    const readyProviders =
      entries?.filter((entry) => entry.enabled && entry.status === "ready") ?? [];
    if (
      !authorized.current ||
      readyProviders.length !== 1 ||
      readyProviders[0].provider !== "opencode"
    )
      return;
    const model = selectFreeOpenCodeModel(readyProviders[0].models);
    if (model) onSelect("opencode", model.id);
  }, [selectionPending, isRefreshing, state, entries, onSelect]);
  const setUp = useCallback(async () => {
    if (!client || !canSetUp || pending.current) return;
    const revision = setupRevision.current;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (!opencode?.enabled)
        await client.patchDaemonConfig({ providers: { opencode: { enabled: true } } });
      if (active.current && authorized.current && revision === setupRevision.current) {
        setupRevision.current++;
        setStarterRequested(true);
        setSetupOpen(true);
      }
    } catch {
      if (active.current)
        setError(
          "OpenCode setup could not start. Check this computer’s connection and try again. (PROVIDER_SETUP_FAILED)",
        );
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }, [client, canSetUp, opencode?.enabled]);
  const start = useCallback(() => {
    void setUp();
  }, [setUp]);
  const noFreeModel = missingFreeStarter(entries, starterRequested);
  return (
    <>
      <ProviderQuickStartContent
        unavailable={state === "unavailable"}
        noFreeModel={noFreeModel}
        connectionState={connectionState}
        canSetUp={canSetUp}
        busy={busy}
        error={error}
        onSetUp={start}
        onConnect={onConnect}
      />
      {setupOpen && canManage ? (
        <ProviderSetupSheet
          serverId={serverId}
          provider="opencode"
          onClose={close}
          onReady={ready}
        />
      ) : null}
    </>
  );
}
