import type { SongRuntimeResult } from "@getpaseo/protocol/song-runtime";

export interface BotsPersonaTarget {
  hostId: string;
  agentIds: readonly string[];
}
export type BotsPersonaActivity = "idle" | "working" | "waiting" | "failed" | "unknown";
/** The one status shown as a quiet icon instead of a text row on the bot landing. */
export const ACTIVITY_NOT_CHECKED_LABEL = "Activity not checked";
export interface BotsPersonaObservation {
  hostId: string;
  name: string;
  scope: string;
  online: boolean;
  supported: boolean;
  authorized: boolean;
  agents: readonly BotsPersonaActivity[];
  callActive: boolean;
  callLabel?: "Connecting call" | "On a call" | "Ending call";
}
export interface BotsPersonaHostStatus {
  hostId: string;
  name: string;
  state: "idle" | "working" | "paused" | "unknown" | "offline" | "unsupported";
  label: string;
}
export interface BotsPersonaSnapshot {
  hosts: readonly BotsPersonaHostStatus[];
  state: BotsPersonaHostStatus["state"];
  label: string;
}

function pausedLabel(host: BotsPersonaObservation, result: SongRuntimeResult): string {
  if (result.durability !== "confirmed") return "Paused · change not saved";
  if (result.cleanup.some((entry) => entry.outcome === "failed"))
    return "Paused · computer cleanup needs attention";
  if (host.callActive || host.agents.includes("working")) return "Paused · stopping active work";
  if (result.cleanup.some((entry) => entry.outcome === "stopping"))
    return "Paused · computer cleanup pending";
  return "Paused";
}

export function botsPersonaHostStatus(
  host: BotsPersonaObservation,
  result: SongRuntimeResult | null,
  failed = false,
): BotsPersonaHostStatus {
  const status = (state: BotsPersonaHostStatus["state"], label: string) => ({
    hostId: host.hostId,
    name: host.name,
    state,
    label,
  });
  if (!host.online) return status("offline", "Offline");
  if (!host.authorized) return status("unknown", "Activity unavailable");
  if (!host.supported) return status("unsupported", "Update computer to check activity");
  if (failed) return status("unknown", "Activity unavailable");
  if (!result) return status("unknown", "Checking activity");
  if (result.paused) return status("paused", pausedLabel(host, result));
  if (result.durability !== "confirmed") return status("unknown", "Activity change not saved");
  if (host.callActive) return status("working", host.callLabel ?? "On a call");
  if (host.agents.includes("working")) return status("working", "Working");
  if (host.agents.includes("waiting")) return status("unknown", "Needs input");
  if (host.agents.includes("failed")) return status("unknown", "Needs attention");
  if (!host.agents.length || host.agents.includes("unknown"))
    return status("unknown", ACTIVITY_NOT_CHECKED_LABEL);
  return status("idle", "Idle");
}

export function botsPersonaSnapshot(hosts: readonly BotsPersonaHostStatus[]): BotsPersonaSnapshot {
  if (!hosts.length) return { hosts, state: "unknown", label: ACTIVITY_NOT_CHECKED_LABEL };
  if (hosts.length === 1) return { hosts, state: hosts[0].state, label: hosts[0].label };
  if (hosts.some((host) => host.state === "working"))
    return { hosts, state: "working", label: "Working" };
  if (hosts.every((host) => host.state === "paused"))
    return { hosts, state: "paused", label: "Paused" };
  if (hosts.some((host) => host.state === "paused"))
    return { hosts, state: "unknown", label: "Partly paused" };
  if (hosts.every((host) => host.state === "idle")) return { hosts, state: "idle", label: "Idle" };
  if (hosts.every((host) => host.state === "offline"))
    return { hosts, state: "offline", label: "Offline" };
  return { hosts, state: "unknown", label: "Some activity unavailable" };
}
