import { createHash } from "node:crypto";
import type { AgentHistoryCacheIdentity } from "./store.js";

export interface AgentHistoryCacheRecord {
  provider: string;
  persistence?: {
    provider: string;
    sessionId: string;
    nativeHandle?: unknown;
    metadata?: unknown;
  } | null;
  cwd: string;
  workspaceId?: string | null;
}

function canonical(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => {
        if (a < b) return -1;
        if (a > b) return 1;
        return 0;
      })
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  }
  throw new Error("AGENT_HISTORY_CACHE_IDENTITY_INVALID");
}
const digest = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");

/** Hashes all persistence configuration; raw handles, homes and credentials never go to disk. */
export function resolveAgentHistoryCacheIdentity(
  record: AgentHistoryCacheRecord,
  projectId: string | null,
): AgentHistoryCacheIdentity | null {
  const persistence = record.persistence;
  if (!persistence?.sessionId || !persistence.provider || !record.provider || !record.cwd)
    return null;
  try {
    return {
      provider: record.provider,
      nativeHandle: digest({
        provider: persistence.provider,
        sessionId: persistence.sessionId,
        nativeHandle: persistence.nativeHandle ?? null,
        metadata: persistence.metadata ?? null,
      }),
      providerHome: persistence.metadata == null ? null : digest(persistence.metadata),
      workspaceId: record.workspaceId ?? null,
      projectId,
      cwd: record.cwd,
    };
  } catch {
    return null;
  }
}
