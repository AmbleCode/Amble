import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import { createContext, useContext } from "react";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import type { AmbleRoutingDaemonClient } from "./host-client";
import { RoutingHealthIndicator } from "./routing-health-indicator";
import type { RoutingHealthStatus } from "./routing-health";
import { useRoutingHealth } from "./use-routing-health";

export interface RoutingSelectorState {
  /** True while Amble Routing is the selected provider on a host that offers it. */
  active: boolean;
  status: RoutingHealthStatus;
  entryName: string | null;
  /** "Model - Key" for the serving entry while healthy; null otherwise. */
  triggerLabel: string | null;
  /** What the picker trigger shows: "Model - Key" while healthy, else the fallback. */
  label: string;
}

/** What a running routed chat is on. A new chat has none: it shows the list's next entry. */
export interface RoutedChatServing {
  entryId: string | null;
  modelId: string | null;
}

export const RoutedChatServingContext = createContext<RoutedChatServing | null>(null);

/**
 * For the composer's model picker: while Amble Routing is the selected provider, a healthy
 * host reports the serving model and key, which the picker shows as "Model - Key". A host
 * without the health snapshot reads "unavailable", never an error.
 */
export function useRoutingSelectorState(
  serverId: string | null,
  selectedProvider: string,
  fallbackLabel: string,
): RoutingSelectorState {
  const id = serverId ?? "";
  const offered = useHostFeature(id, "ambleRouting");
  const active = offered && selectedProvider === LYRE_ROUTING_PROVIDER_ID;
  const daemon = useHostRuntimeClient(id) as unknown as AmbleRoutingDaemonClient | null;
  const chat = useContext(RoutedChatServingContext);
  const health = useRoutingHealth(daemon, active);
  const { status, entryName } = health;
  // The host's health names the entry a new chat would start on; a running chat may be elsewhere.
  const modelId = chat?.modelId ?? health.modelId;
  const keyLabel = chat
    ? (health.entries?.find((entry) => entry.id === chat.entryId)?.label ?? null)
    : health.keyLabel;
  let triggerLabel: string | null = null;
  if (active && status.kind === "running") {
    if (modelId && keyLabel && modelId !== keyLabel) triggerLabel = `${modelId} - ${keyLabel}`;
    else triggerLabel = modelId ?? keyLabel;
  }
  return { active, status, entryName, triggerLabel, label: triggerLabel ?? fallbackLabel };
}

/** Beside the model picker: only states that need attention; a healthy state shows in the picker. */
export function RoutingHealthBadge({ state }: { state: RoutingSelectorState }) {
  if (!state.active || state.triggerLabel) return null;
  return <RoutingHealthIndicator status={state.status} entryName={state.entryName} compact />;
}
