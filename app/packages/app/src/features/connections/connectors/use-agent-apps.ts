import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { connectorText, replaceConnectorRow, type ConnectorsLoadState } from "./model";
import { connectorAgentAppsQueryKey } from "./query-keys";
import { useConnectorsPort, type ConnectorsManageInput } from "./use-connectors";

export interface ConnectorFeedback {
  connectorId: string;
  ok: boolean;
  code?: string;
}

export interface AgentApps {
  rows: readonly ConnectorRow[];
  /** The computer these rows belong to. */
  serverId: string;
  /** Why the app list is missing right now; null when it is shown. */
  notice: { text: string; retry?: () => void } | null;
  /** The list is still being read, or could not be: apps may be connected. */
  loading: boolean;
  failed: boolean;
  computerName: string;
  /** The host takes a fixed sign-in return port and can reuse the client it kept. */
  oauthOptions: boolean;
  /** The host enforces per-agent connector availability switches. */
  agentAvailability: boolean;
  /** The host supports adding and removing multiple accounts per connector. */
  multiAccount: boolean;
  active: boolean;
  pendingId: string | null;
  feedback: ConnectorFeedback | null;
  manage(row: ConnectorRow, input: Omit<ConnectorsManageInput, "connectorId">): void;
  refresh(): void;
}

const NO_ROWS: readonly ConnectorRow[] = [];

/**
 * The selected computer's apps that agents can use (connector catalogue, ADR-0161). The screen
 * sends only a connector id and what the Owner typed; the host owns endpoints, keys, tokens and
 * tool approval.
 */
export function useAgentApps(
  serverId: string,
  /** `enabled: false` reads nothing; turning it on reads again. */
  { enabled = true }: { enabled?: boolean } = {},
): AgentApps {
  const { t } = useTranslation();
  const {
    port,
    connected,
    supported,
    canManage,
    computerName,
    oauthOptions,
    agentAvailability,
    multiAccount,
  } = useConnectorsPort(serverId);
  const active = usePanelVisible() && enabled;
  const queryClient = useQueryClient();
  const allowed = connected && supported && canManage;
  // The port is stored with its result so another computer's rows are never shown.
  const [stored, setStored] = useState<{ port: typeof port; load: ConnectorsLoadState }>({
    port: null,
    load: { status: "loading" },
  });
  const [reload, setReload] = useState(0);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ConnectorFeedback | null>(null);

  // The last state seen per app, so a change made outside this screen (a sign-in finishing in
  // the computer's browser) is noticed on the next read.
  const seenStates = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    if (!active || !allowed || !port) return;
    let alive = true;
    void port
      .load()
      .then((catalogue) => {
        if (!alive) return catalogue;
        const next = new Map(catalogue.rows.map((row) => [row.definition.id, row.account.state]));
        const previous = seenStates.current;
        seenStates.current = next;
        if (previous && [...next].some(([id, state]) => previous.get(id) !== state)) {
          void queryClient.invalidateQueries({ queryKey: connectorAgentAppsQueryKey(serverId) });
        }
        setStored({ port, load: { status: "ready", rows: catalogue.rows } });
        return catalogue;
      })
      .catch((error: unknown) => {
        if (alive) setStored({ port, load: { status: "error", code: errorCode(error) } });
      });
    return () => {
      alive = false;
    };
  }, [port, active, allowed, reload, queryClient, serverId]);

  const refresh = useCallback(() => setReload((value) => value + 1), []);

  const manage = useCallback<AgentApps["manage"]>(
    (row, input) => {
      if (!port || !active || !allowed) return;
      const connectorId = row.definition.id;
      setPendingId(connectorId);
      setFeedback(null);
      void port
        .manage({ connectorId, ...input })
        .then((result) => {
          setStored((current) =>
            current.port === port && current.load.status === "ready"
              ? {
                  port,
                  load: {
                    status: "ready",
                    rows: replaceConnectorRow(current.load.rows, result.account),
                  },
                }
              : current,
          );
          // App commands in this computer's composers follow the change (ADR-0333).
          void queryClient.invalidateQueries({ queryKey: connectorAgentAppsQueryKey(serverId) });
          // The host decides which apps remain listed once a connection is gone.
          if (input.action === "disconnect" || input.action === "delete") {
            setReload((value) => value + 1);
          }
          setFeedback({
            connectorId,
            ok: result.ok,
            ...(result.diagnostic ? { code: result.diagnostic } : {}),
          });
          return result;
        })
        .catch((error: unknown) => {
          setFeedback({ connectorId, ok: false, code: errorCode(error) });
        })
        .finally(() => setPendingId(null));
    },
    [port, active, allowed, queryClient, serverId],
  );

  const load: ConnectorsLoadState = stored.port === port ? stored.load : { status: "loading" };
  const rows = allowed && load.status === "ready" ? load.rows : NO_ROWS;
  const notice = ((): AgentApps["notice"] => {
    if (!connected) return { text: connectorText(t, "offline") };
    if (!supported) return { text: connectorText(t, "olderHost") };
    if (!canManage) return { text: connectorText(t, "denied") };
    if (load.status === "loading") return { text: connectorText(t, "loading") };
    if (load.status === "error")
      return { text: connectorText(t, "loadError", { code: load.code }), retry: refresh };
    return null;
  })();

  return {
    rows,
    serverId,
    notice,
    loading: allowed && load.status === "loading",
    failed: !connected || (allowed && load.status === "error"),
    computerName,
    oauthOptions,
    agentAvailability,
    multiAccount,
    active,
    pendingId,
    feedback,
    manage,
    refresh,
  };
}

function errorCode(error: unknown): string {
  if (error instanceof Error) {
    if (error.message.startsWith("CONNECTOR_")) return error.message;
    if (error.message === "NO_CLIENT") return "CONNECTOR_UNAVAILABLE";
  }
  return "CONNECTOR_UNAVAILABLE";
}
