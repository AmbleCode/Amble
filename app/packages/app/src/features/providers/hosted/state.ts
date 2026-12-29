// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ExternalBotsRequest, HostedProviderVendor } from "@getpaseo/protocol/external-bots";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

export const vendors = {
  "grok-bot": { label: "Grok Bot (hosted)", wake: "Grok Bot routine webhook" },
  chatgpt: { label: "ChatGPT dots (hosted)", wake: null },
  gemini: { label: "Gemini (hosted)", wake: null },
  muse: { label: "Meta Muse (hosted)", wake: null },
  "claude-duet": { label: "Claude Duet (hosted)", wake: null },
  "claude-code-routine": {
    label: "Claude Code scheduled task (hosted)",
    wake: "Routine API trigger",
  },
  other: { label: "Other hosted agent", wake: null },
} satisfies Record<HostedProviderVendor, { label: string; wake: string | null }>;

export interface HostedProvider {
  id: string;
  name: string;
  vendor: HostedProviderVendor;
  enabled: boolean;
  paused: boolean;
  wakeMethod: string;
  lastSeenAt: string | null;
  nextCheckInAt: string | null;
  lastError: string | null;
  wake: { kind: string; url: string } | null;
}

export interface HostedStatus {
  hostedChats?: true;
  enabled: boolean;
  publicBaseUrl: string | null;
  connectorUrl: string | null;
  bots: HostedProvider[];
}

export interface HostedQuestion {
  id: string;
  botName: string;
  taskId: string | null;
  question: string;
  context: string | null;
  choices: string[];
  status: "open" | "answered" | "canceled";
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
}

interface HostedReport {
  at: string;
  text: string;
  untrusted: true;
}

export interface HostedTask {
  id: string;
  title: string;
  instructions: string;
  status: "queued" | "in_progress" | "completed" | "failed" | "canceled";
  progress: HostedReport[];
  result: HostedReport | null;
}

export interface HostedChat {
  canSend: boolean;
  providerName: string;
  vendor: HostedProviderVendor;
  wakeMethod: string;
  tasks: HostedTask[];
  questions: HostedQuestion[];
}

export interface HostedChatSummary {
  botId: string;
  chatId: string | null;
  title: string;
  updatedAt: string;
}

export interface HostedCredentials {
  bot: HostedProvider;
  token: string;
  consentKey: string;
}

type ReadRequest = Extract<
  ExternalBotsRequest,
  {
    action: "status" | "list_hosted_chats" | "read_hosted_chat" | "needs_you";
  }
>;

function useHostedOwner(serverId: string) {
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "externalBots");
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId);
  return { client, available: Boolean(supported && connected && owner && client) };
}

export function useHostedQuery<T>(
  serverId: string,
  request: ReadRequest,
  active = true,
  refetchInterval?: number,
) {
  const { client, available } = useHostedOwner(serverId);
  const query = useFetchQuery({
    queryKey: ["hosted-providers", serverId, request],
    dataShape: "value",
    staleTimeMs: 0,
    enabled: available && active,
    queryFn: async () => (await client!.requestExternalBots(request)).result as T,
    retry: false,
    refetchInterval,
  });
  return { ...query, data: available ? query.data : undefined, available };
}

export function useHostedAction(serverId: string) {
  const { client, available } = useHostedOwner(serverId);
  const queries = useQueryClient();
  return useMutation({
    gcTime: 0,
    mutationFn: async (request: ExternalBotsRequest) => {
      if (!available || !client) throw new Error("Host unavailable");
      return (await client.requestExternalBots(request)).result;
    },
    onSuccess: () => queries.invalidateQueries({ queryKey: ["hosted-providers", serverId] }),
  });
}

export function hostedError(error: unknown, fallback: string): string {
  switch (error instanceof Error ? error.message : "") {
    case "EXTERNAL_BOTS_INVALID":
      return "Check the details and try again.";
    case "EXTERNAL_BOTS_LIMIT":
      return "The hosted connector has reached its saved-work limit.";
    case "EXTERNAL_BOTS_NOT_FOUND":
      return "The hosted provider or task is no longer available.";
    case "EXTERNAL_BOTS_CONFLICT":
      return "The provider or task changed. Check its status and try again.";
    default:
      return fallback;
  }
}

export function hostedProviderHint(provider: HostedProvider, connectorEnabled: boolean): string {
  if (!connectorEnabled) return "Connector off";
  if (provider.paused || !provider.enabled) return "Disabled";
  if (provider.lastError) return "Wake failed. Waiting for check-in.";
  if (!provider.lastSeenAt) return "Waiting for first check-in";
  return provider.wakeMethod === "check-in" ? "Check-in only" : "Wake configured";
}
