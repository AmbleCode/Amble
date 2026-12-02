import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { ConnectorAgentApp } from "@getpaseo/protocol/connectors";
import { useAgentCommandsQuery } from "@/hooks/use-agent-commands-query";
import { useFetchQuery } from "@/data/query";
import type { PluginClientSlashCommand } from "@/plugins/client-slash-commands";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import {
  appCommandDescriptionKey,
  appCommandPrompt,
  appCommandRefusal,
  appCommandRefusalKey,
  buildAppCommands,
  builtInCommandNames,
  matchAppCommand,
  type AppCommand,
} from "./app-commands";
import { connectorAgentAppsQueryKey } from "./query-keys";
import { connectorText } from "./model";

export interface AppSlashCommands {
  commands: readonly AppCommand[];
  /** Rows for the `/` menu, in the plugin command shape the menu already renders. */
  menu: PluginClientSlashCommand[];
  /** The prompt for an app command that can be sent; null for any other text. */
  expand(text: string): string | null;
  /** Why an app command cannot be sent yet, with its code; null otherwise. */
  refusal(text: string): string | null;
}

const NO_APPS: readonly ConnectorAgentApp[] = [];
const NO_COMMANDS: readonly AppCommand[] = [];

/**
 * App commands for one existing agent (ADR-0333). Offered only to the computer's Owner, on a
 * host that reports agent apps, once the provider's own commands are known so none is
 * shadowed. The list is keyed by computer, agent and lifecycle state, so a reload, a host
 * switch or another agent never reuses an earlier answer.
 */
export function useAppSlashCommands(input: {
  serverId: string;
  agentId: string;
  enabled: boolean;
  pluginCommands: readonly { name: string }[];
}): AppSlashCommands {
  const { t } = useTranslation();
  const { serverId, agentId } = input;
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "connectorAgentApps");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const status = useSessionStore(
    (state) => state.sessions[serverId]?.agents?.get(agentId)?.status ?? null,
  );
  const active = input.enabled && connected && supported && canManage && status !== null;
  const provider = useAgentCommandsQuery({ serverId, agentId, enabled: active });
  const apps = useFetchQuery({
    queryKey: connectorAgentAppsQueryKey(serverId, agentId, status ?? ""),
    queryFn: async () => {
      if (!client) throw new Error("CONNECTOR_UNAVAILABLE");
      return (await client.listConnectorAgentApps(agentId)).apps;
    },
    enabled: active && !!client,
    // "value": a list shape would keep the previous key's data, another agent's or computer's apps.
    dataShape: "value",
    staleTimeMs: 30_000,
  });
  const providerKnown = !provider.isLoading && !provider.isError;
  const appList =
    active && providerKnown && !apps.isPlaceholderData ? (apps.data ?? NO_APPS) : NO_APPS;
  const commands = useMemo(
    () =>
      appList.length === 0
        ? NO_COMMANDS
        : buildAppCommands({
            apps: appList,
            reserved: [
              ...builtInCommandNames(),
              ...input.pluginCommands.map((command) => command.name),
              ...provider.commands.map((command) => command.name),
            ],
          }),
    [appList, input.pluginCommands, provider.commands],
  );
  const tag = connectorText(t, "appCommandTag");
  const hint = connectorText(t, "appCommandHint");
  const menu = useMemo<PluginClientSlashCommand[]>(
    () =>
      commands.map((command) => ({
        pluginId: tag,
        name: command.name,
        description: connectorText(t, appCommandDescriptionKey(command), {
          name: command.appName,
        }),
        argumentHint: hint,
        // Picking a row inserts the command; sending goes through `expand`, never here.
        run: () => Promise.reject(new Error("CONNECTOR_UNAVAILABLE")),
      })),
    [commands, hint, t, tag],
  );
  const expand = useCallback(
    (text: string) => {
      const matched = matchAppCommand(text, commands);
      if (!matched || appCommandRefusal(matched.command)) return null;
      return appCommandPrompt(matched.command, matched.request);
    },
    [commands],
  );
  const refusal = useCallback(
    (text: string) => {
      const matched = matchAppCommand(text, commands);
      const code = matched ? appCommandRefusal(matched.command) : null;
      if (!matched || !code) return null;
      return connectorText(t, appCommandRefusalKey(code), {
        name: matched.command.appName,
        command: matched.command.name,
        code,
      });
    },
    [commands, t],
  );
  return useMemo(() => ({ commands, menu, expand, refusal }), [commands, menu, expand, refusal]);
}
