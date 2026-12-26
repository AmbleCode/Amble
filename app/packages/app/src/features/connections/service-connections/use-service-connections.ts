import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type {
  ConnectionsAccessTokenSaveResult,
  ServiceConnectionClientSaveResult,
  ServiceConnectionAgentTool,
  ServiceConnectionSummary,
} from "@getpaseo/protocol/messages";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useFetchQuery } from "@/data/query";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useHostFeature } from "@/runtime/host-features";
import {
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeSnapshot,
  useHosts,
} from "@/runtime/host-runtime";
import { isLoopbackEndpoint } from "@/types/host-connection";
import { openExternalUrl } from "@/utils/open-external-url";
import { toIntegrationConnectionProvider } from "./model";

export function serviceConnectionsQueryKey(serverId: string | null) {
  return ["service-connections", serverId] as const;
}

export type ServiceConnectionOAuthFailureCode =
  | "start_failed"
  | "open_failed"
  | "oauth_not_configured"
  | "unknown_provider"
  | "unsupported"
  | "already_pending"
  | "denied"
  | "expired"
  | "failed"
  | "client_rejected";

export type ServiceConnectionAttempt =
  | {
      kind: "waiting";
      providerId: string;
      attemptId: string;
      authorizationUrl: string;
      expiresAt: string;
      openFailed: boolean;
    }
  | { kind: "failed"; providerId: string; code: ServiceConnectionOAuthFailureCode };

interface UseServiceConnectionsResult {
  connections: ServiceConnectionSummary[] | null;
  /** What each connection gives agents, by providerId; empty on a host that does not say. */
  agentTools: ServiceConnectionAgentTools;
  isLoading: boolean;
  isError: boolean;
  isConnected: boolean;
  supported: boolean;
  integrationsSupported: boolean;
  /** Loopback OAuth only completes when the browser is on the selected computer. */
  canStartOAuthOnThisDevice: boolean;
  /** How this app reaches the computer, to explain why sign-in cannot run here. */
  signInRoute: { computerName: string; viaRelay: boolean; appOnComputer: boolean };
  startingProviderId: string | null;
  attempt: ServiceConnectionAttempt | null;
  startOAuth: (providerId: string) => Promise<void>;
  saveClient: (
    providerId: string,
    clientId: string,
    clientSecret?: string,
  ) => Promise<ServiceConnectionClientSaveResult>;
  saveAccessToken: (
    providerId: string,
    accessToken: string,
  ) => Promise<ConnectionsAccessTokenSaveResult>;
  reopenSignIn: () => Promise<void>;
  dismissAttempt: () => void;
  disconnect: (connection: ServiceConnectionSummary) => Promise<void>;
  refresh: () => Promise<void>;
}

export type ServiceConnectionAgentTools = Readonly<Record<string, ServiceConnectionAgentTool[]>>;
const NO_AGENT_TOOLS: ServiceConnectionAgentTools = {};

const OAUTH_POLL_INTERVAL_MS = 3000;
const OAUTH_FIRST_POLL_DELAY_MS = 1200;

function isLoopbackConnection(
  connection: { type: string; endpoint?: string } | null | undefined,
): boolean {
  if (!connection) return false;
  if (connection.type === "directSocket" || connection.type === "directPipe") return true;
  if (connection.type !== "directTcp" || typeof connection.endpoint !== "string") return false;
  return isLoopbackEndpoint(connection.endpoint);
}

/**
 * Read and manage the services the selected computer advertises. The server
 * owns the catalog, OAuth flow and credentials; this hook only renders what the
 * host sends and forwards the four existing connections RPCs.
 */
export function useServiceConnections(serverId: string | null): UseServiceConnectionsResult {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId ?? "");
  const isConnected = useHostRuntimeIsConnected(serverId ?? "");
  const snapshot = useHostRuntimeSnapshot(serverId ?? "");
  const supported = useHostFeature(serverId, "serviceConnections");
  const integrationsSupported = useHostFeature(serverId, "integrationsConnections");
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => serviceConnectionsQueryKey(serverId), [serverId]);
  const [startingProviderId, setStartingProviderId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<ServiceConnectionAttempt | null>(null);

  const query = useFetchQuery({
    queryKey,
    enabled: Boolean(visible && serverId && client && isConnected && supported),
    dataShape: "value",
    staleTimeMs: 10_000,
    queryFn: async () => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      const result = await client.listServiceConnections();
      return { connections: result.connections, agentTools: result.agentTools ?? NO_AGENT_TOOLS };
    },
  });

  const canStartOAuthOnThisDevice = useMemo(
    () => isLoopbackConnection(snapshot?.activeConnection),
    [snapshot?.activeConnection],
  );

  const computerName =
    useHosts().find((host) => host.serverId === serverId)?.label ?? serverId ?? "";
  const appOnComputer = useIsLocalDaemon(serverId ?? "");
  const viaRelay = snapshot?.activeConnection?.type === "relay";
  const signInRoute = useMemo(
    () => ({ computerName, viaRelay, appOnComputer }),
    [appOnComputer, computerName, viaRelay],
  );

  const startOAuth = useCallback(
    async (providerId: string) => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      setStartingProviderId(providerId);
      setAttempt(null);
      try {
        const { result } = await client.startServiceConnectionOAuth({ providerId });
        if (result.status === "error") {
          setAttempt({ kind: "failed", providerId, code: result.code });
          return;
        }
        setAttempt({
          kind: "waiting",
          providerId,
          attemptId: result.attemptId,
          authorizationUrl: result.authorizationUrl,
          expiresAt: result.expiresAt,
          openFailed: false,
        });
        try {
          await openExternalUrl(result.authorizationUrl);
        } catch {
          setAttempt((current) =>
            current?.kind === "waiting" && current.attemptId === result.attemptId
              ? { ...current, openFailed: true }
              : current,
          );
        }
      } catch {
        setAttempt({ kind: "failed", providerId, code: "start_failed" });
      } finally {
        setStartingProviderId(null);
      }
    },
    [client, t],
  );

  const saveClient = useCallback(
    async (providerId: string, clientId: string, clientSecret?: string) => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      const { result } = await client.saveServiceConnectionOAuthClient({
        providerId,
        clientId,
        ...(clientSecret ? { clientSecret } : {}),
      });
      if (result.status === "saved") {
        await queryClient.invalidateQueries({ queryKey });
      }
      return result;
    },
    [client, queryClient, queryKey, t],
  );

  const saveAccessToken = useCallback(
    async (providerId: string, accessToken: string) => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      const { result } = await client.saveServiceConnectionAccessToken({
        providerId,
        accessToken,
      });
      if (result.status === "saved") {
        await queryClient.invalidateQueries({ queryKey });
      }
      return result;
    },
    [client, queryClient, queryKey, t],
  );

  const reopenSignIn = useCallback(async () => {
    if (attempt?.kind !== "waiting") return;
    try {
      await openExternalUrl(attempt.authorizationUrl);
      setAttempt({ ...attempt, openFailed: false });
    } catch {
      setAttempt({ ...attempt, openFailed: true });
    }
  }, [attempt]);

  const dismissAttempt = useCallback(() => setAttempt(null), []);

  useEffect(() => {
    if (attempt?.kind !== "waiting" || !client) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const { attemptId, providerId } = attempt;
    const expiresAtMs = Date.parse(attempt.expiresAt);
    const poll = async () => {
      if (cancelled) return;
      if (Number.isFinite(expiresAtMs) && Date.now() >= expiresAtMs) {
        setAttempt({ kind: "failed", providerId, code: "expired" });
        return;
      }
      try {
        const response = await client.getServiceConnectionOAuthStatus({ attemptId });
        if (cancelled) return;
        switch (response.attemptStatus) {
          case "pending":
            timer = setTimeout(poll, OAUTH_POLL_INTERVAL_MS);
            return;
          case "connected":
            await queryClient.invalidateQueries({ queryKey });
            if (!cancelled) setAttempt(null);
            return;
          case "denied":
            setAttempt({ kind: "failed", providerId, code: "denied" });
            return;
          case "expired":
            setAttempt({ kind: "failed", providerId, code: "expired" });
            return;
          case "failed":
            setAttempt({
              kind: "failed",
              providerId,
              // The host marks the row when the provider refused its client ID or secret.
              code:
                response.connection?.unavailableReason === "oauth_not_configured"
                  ? "client_rejected"
                  : "failed",
            });
            return;
        }
      } catch {
        if (!cancelled) setAttempt({ kind: "failed", providerId, code: "failed" });
      }
    };
    timer = setTimeout(poll, OAUTH_FIRST_POLL_DELAY_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [attempt, client, queryClient, queryKey]);

  const disconnect = useCallback(
    async (connection: ServiceConnectionSummary) => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      if (connection.authKind === "oauth") {
        await client.disconnectServiceConnection({ providerId: connection.providerId });
      } else {
        const provider = toIntegrationConnectionProvider(connection.providerId);
        if (!provider) {
          throw new Error("This computer does not report a token editor for this service.");
        }
        await client.removeIntegrationConnection({ provider });
      }
      await queryClient.invalidateQueries({ queryKey });
    },
    [client, queryClient, queryKey, t],
  );

  const refresh = useCallback(async () => {
    await query.refetch();
  }, [query]);

  return {
    connections: query.data?.connections ?? null,
    agentTools: query.data?.agentTools ?? NO_AGENT_TOOLS,
    isLoading: query.isLoading,
    isError: query.isError,
    isConnected,
    supported,
    integrationsSupported,
    canStartOAuthOnThisDevice,
    signInRoute,
    startingProviderId,
    attempt,
    startOAuth,
    saveClient,
    saveAccessToken,
    reopenSignIn,
    dismissAttempt,
    disconnect,
    refresh,
  };
}
