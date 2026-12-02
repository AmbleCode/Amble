// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  resolveHostConnectionScope,
  type HostConnection,
  type HostConnectionScope,
} from "@/types/host-connection";

export interface ConnectionCandidate {
  connectionId: string;
  connection: HostConnection;
}

export type ConnectionProbeState =
  | { status: "pending"; latencyMs: null }
  | { status: "unavailable"; latencyMs: null }
  | { status: "available"; latencyMs: number; scope?: HostConnectionScope };

export interface SelectBestConnectionInput {
  candidates: ConnectionCandidate[];
  probeByConnectionId: Map<string, ConnectionProbeState>;
  /** A saved relay pairing may currently use its authenticated LAN/overlay route. */
  observedScopes?: ReadonlyMap<string, HostConnectionScope>;
}

function getAvailableLatency(input: {
  connectionId: string;
  probeByConnectionId: Map<string, ConnectionProbeState>;
}): number | null {
  const probe = input.probeByConnectionId.get(input.connectionId);
  return probe?.status === "available" ? probe.latencyMs : null;
}

function candidateScope(
  input: SelectBestConnectionInput,
  candidate: ConnectionCandidate,
): HostConnectionScope {
  const probe = input.probeByConnectionId.get(candidate.connectionId);
  return (
    input.observedScopes?.get(candidate.connectionId) ??
    (probe?.status === "available" ? probe.scope : undefined) ??
    resolveHostConnectionScope(candidate.connection)
  );
}

export function selectBestConnection(input: SelectBestConnectionInput): string | null {
  const { candidates, probeByConnectionId } = input;
  if (candidates.length === 0) {
    return null;
  }

  let bestConnectionId: string | null = null;
  let bestLatency: number | null = null;
  let bestIsLocal = false;

  for (const candidate of candidates) {
    const latencyMs = getAvailableLatency({
      connectionId: candidate.connectionId,
      probeByConnectionId,
    });
    if (latencyMs === null) {
      continue;
    }
    const isLocal = candidateScope(input, candidate) === "local";
    if (
      bestLatency === null ||
      (isLocal && !bestIsLocal) ||
      (isLocal === bestIsLocal && latencyMs < bestLatency)
    ) {
      bestConnectionId = candidate.connectionId;
      bestLatency = latencyMs;
      bestIsLocal = isLocal;
    }
  }

  return bestConnectionId;
}

/** Local routes take priority; changes within one scope still need a latency improvement. */
export function selectConnectionUpgrade(
  input: SelectBestConnectionInput & {
    activeConnectionId: string;
    minimumLatencyImprovementMs: number;
  },
): string | null {
  const bestId = selectBestConnection(input);
  if (!bestId || bestId === input.activeConnectionId) return null;
  const active = input.candidates.find(
    (candidate) => candidate.connectionId === input.activeConnectionId,
  );
  const best = input.candidates.find((candidate) => candidate.connectionId === bestId);
  const activeProbe = input.probeByConnectionId.get(input.activeConnectionId);
  const bestProbe = input.probeByConnectionId.get(bestId);
  if (!active || !best || activeProbe?.status !== "available" || bestProbe?.status !== "available")
    return null;
  if (candidateScope(input, active) !== "local" && candidateScope(input, best) === "local")
    return bestId;
  return activeProbe.latencyMs - bestProbe.latencyMs >= input.minimumLatencyImprovementMs
    ? bestId
    : null;
}
