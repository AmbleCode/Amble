export interface PreviewErrorScope {
  serverId: string;
  workspaceId: string;
  browserId: string;
  cwd: string;
}
export interface PreviewErrorObservation {
  observedAt: string;
  code: "PREVIEW_CONSOLE_ERROR_OBSERVED";
  message: string;
  line: number | null;
}
export interface PreviewErrorEvidence {
  availability: "available" | "paused" | "unavailable";
  reason: string | null;
  scope: Pick<PreviewErrorScope, "serverId" | "workspaceId" | "browserId">;
  observations: readonly PreviewErrorObservation[];
  dropped: number;
  assessment: "observed-errors-only";
}
interface Entry {
  token: symbol;
  evidence: PreviewErrorEvidence;
}
const entries = new Map<string, Entry>();
const key = (scope: PreviewErrorScope) =>
  JSON.stringify([scope.serverId, scope.workspaceId, scope.browserId, scope.cwd]);
export function getScopedPreviewErrorEvidence(scope: PreviewErrorScope): PreviewErrorEvidence {
  const entry = entries.get(key(scope));
  return entry
    ? {
        ...entry.evidence,
        scope: { ...entry.evidence.scope },
        observations: entry.evidence.observations.map((item) => ({
          observedAt: item.observedAt,
          code: item.code,
          message: item.message,
          line: item.line,
        })),
      }
    : {
        availability: "unavailable",
        reason:
          "PREVIEW_ERROR_EVIDENCE_UNAVAILABLE: No supported local Electron project guest is collecting for this scope. Native, remote and non-Electron surfaces are unavailable.",
        scope: {
          serverId: scope.serverId,
          workspaceId: scope.workspaceId,
          browserId: scope.browserId,
        },
        observations: [],
        dropped: 0,
        assessment: "observed-errors-only",
      };
}

/** Only collectors bound to this exact authorized checkout participate in its review. */
export function getWorkspacePreviewErrorEvidence(
  scope: Omit<PreviewErrorScope, "browserId">,
): PreviewErrorEvidence[] {
  const result: PreviewErrorEvidence[] = [];
  for (const id of entries.keys()) {
    const [serverId, workspaceId, browserId, cwd] = JSON.parse(id) as string[];
    if (serverId === scope.serverId && workspaceId === scope.workspaceId && cwd === scope.cwd) {
      result.push(getScopedPreviewErrorEvidence({ ...scope, browserId: browserId! }));
    }
  }
  return result;
}
export function openEvidence(scope: PreviewErrorScope) {
  const token = Symbol("preview evidence owner");
  const id = key(scope);
  const evidence = getScopedPreviewErrorEvidence(scope);
  entries.delete(id);
  entries.set(id, { token, evidence });
  while (entries.size > 32) entries.delete(entries.keys().next().value!);
  const update = (change: Partial<PreviewErrorEvidence>) => {
    const entry = entries.get(id);
    if (entry?.token === token) entry.evidence = { ...entry.evidence, ...change };
  };
  return {
    update,
    add(observation: PreviewErrorObservation) {
      const entry = entries.get(id);
      if (entry?.token !== token) return;
      const observations = [...entry.evidence.observations, observation];
      const overflow = Math.max(0, observations.length - 20);
      update({ observations: observations.slice(-20), dropped: entry.evidence.dropped + overflow });
    },
    dispose() {
      update({
        availability: "unavailable",
        reason:
          "PREVIEW_ERROR_EVIDENCE_STOPPED: Collection stopped; retained observations are historical, not a health check.",
      });
    },
  };
}
