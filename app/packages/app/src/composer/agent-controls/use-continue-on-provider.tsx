import { useCallback } from "react";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import type { AgentProvider, ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { AgentProviderDefinition } from "@getpaseo/protocol/provider-manifest";
import {
  buildProviderSelectorProviders,
  buildSelectableProviderSelectorProviders,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import { withContinueProviders } from "@/composer/agent-controls/utils";
import { useToast } from "@/contexts/toast-context";
import {
  explainBlockedPlan,
  useProviderContinue,
  type ContinueTarget,
  type ProviderContinueClient,
} from "@/features/providers/provider-continuation";
import { useSessionStore } from "@/stores/session-store";

const DISCONNECTED_CLIENT: ProviderContinueClient = {
  continueAgentOnProvider: () =>
    Promise.reject(
      Object.assign(new Error("DAEMON_CONNECTION_LOST"), { code: "DAEMON_CONNECTION_LOST" }),
    ),
};

/**
 * Moves the running chat to a model on another provider: same agent, timeline, title and
 * workspace, with the history carried over by the host (`continueAgentOnProvider`). This is the
 * same switch the Bot panel offers; the history goes to a new vendor, so each provider is
 * approved once per device before the first move. A failure leaves the chat where it was.
 */
export function useContinueOnProvider(input: {
  serverId: string;
  agentId: string;
  supported: boolean;
  client: ProviderContinueClient | null;
  agent: { provider: string; model?: string | null } | null;
  /** The host refused the move; the chat is still where it was. */
  onMoveFailed?: (provider: string, modelId: string) => void;
}): { continueOn(keyId: string, modelId: string): void } {
  const { serverId, agentId, supported, client, agent, onMoveFailed } = input;
  const toast = useToast();
  const busy = useSessionStore((state) => {
    const current = state.sessions[serverId]?.agents.get(agentId);
    return Boolean(current && (current.status === "running" || current.pendingPermissions.length));
  });
  const continuer = useProviderContinue({
    client: client ?? DISCONNECTED_CLIENT,
    agentId,
    capabilitySupported: supported,
    current: { provider: agent?.provider ?? "", model: agent?.model ?? null },
    busy,
  });
  const { request } = continuer;

  const run = useCallback(
    async (target: ContinueTarget) => {
      const outcome = await request(target);
      if (outcome.status === "failed") {
        toast.error(outcome.message);
        onMoveFailed?.(target.provider, target.model ?? "");
      } else if (outcome.status === "blocked") toast.error(explainBlockedPlan(outcome.reason));
      return outcome;
    },
    [onMoveFailed, request, toast],
  );
  const continueOn = useCallback(
    (keyId: string, modelId: string) => {
      const target: ContinueTarget = modelId
        ? { provider: keyId, model: modelId }
        : { provider: keyId };
      void run(target);
    },
    [run],
  );
  return { continueOn };
}

/**
 * Whether a pick moves a chat now, instead of waiting for the next message. A chat whose last turn
 * failed has work to carry on, which the host only does for a move it makes itself. Amble Routing
 * is a list of connections, so only the host can put a chat on it.
 */
export function movesChatNow(input: {
  supported: boolean;
  target: string;
  /** The provider the chat's session is really on, also when it is routed. */
  current: string | undefined;
  status: string | undefined;
}): boolean {
  if (!input.supported || input.target === input.current) return false;
  return input.status === "error" || input.target === LYRE_ROUTING_PROVIDER_ID;
}

/**
 * The picker's providers for a running chat: the chat's own provider, plus every other enabled
 * provider when the host can continue a chat elsewhere, so the person can always go back and
 * choose a different model.
 */
export function buildAgentModelSelectorProviders(input: {
  selectedEntry: ProviderSnapshotEntry | null | undefined;
  definitions: AgentProviderDefinition[];
  models: Parameters<typeof buildProviderSelectorProviders>[0]["modelsByProvider"];
  continueEntries: ProviderSnapshotEntry[] | undefined;
  continueSupported: boolean;
}): ProviderSelectorProvider[] {
  const inPlace = input.selectedEntry
    ? buildSelectableProviderSelectorProviders([input.selectedEntry], {
        selectedProvider: input.selectedEntry.provider,
      })
    : buildProviderSelectorProviders({
        providerDefinitions: input.definitions,
        modelsByProvider: input.models,
      });
  return withContinueProviders(
    inPlace,
    input.continueSupported ? input.continueEntries?.filter((entry) => entry.enabled) : undefined,
  );
}

/**
 * A pick on the chat's own provider changes the model in place; a pick on any other provider
 * moves the same chat there.
 */
export function useSelectProviderAndModel(input: {
  serverId: string;
  agentId: string;
  supported: boolean;
  client: ProviderContinueClient | null;
  agent: { provider: string; model?: string | null } | null;
  currentProvider: string | undefined;
  selectInPlace: (modelId: string) => unknown;
  onMoveFailed?: (provider: string, modelId: string) => void;
}): (provider: AgentProvider, modelId: string) => void {
  const { currentProvider, selectInPlace, ...rest } = input;
  const { continueOn } = useContinueOnProvider(rest);
  return useCallback(
    (provider, modelId) => {
      if (provider === currentProvider) {
        void selectInPlace(modelId);
        return;
      }
      continueOn(provider, modelId);
    },
    [continueOn, currentProvider, selectInPlace],
  );
}
