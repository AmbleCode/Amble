// Per-agent connector availability store.
//
// Stores only opt-out disables (agentId -> disabled connector IDs), so existing connected accounts
// keep working and stay available to every agent they are available to today.
// A file that exists but cannot be read or understood fails closed: callers treat every connector
// as unavailable for every agent until the owner fixes or replaces the file.
// oxlint-disable-next-line paseo/no-sync-io
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ConnectorAvailabilityFileState } from "@getpaseo/protocol/connectors";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";

export const CONNECTOR_AVAILABILITY_FILE = path.join("connectors", "agent-availability.json");

const SAFE_AGENT_ID = /^[A-Za-z0-9._:-]{1,200}$/;
const SAFE_CONNECTOR_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type ConnectorAvailabilityRead =
  | { fileState: "missing"; disabledByAgent: Record<string, string[]> }
  | { fileState: "ok"; disabledByAgent: Record<string, string[]> }
  | { fileState: "unreadable"; disabledByAgent: null; reason: string };

export function connectorAvailabilityPath(home: string): string {
  return path.join(home, CONNECTOR_AVAILABILITY_FILE);
}

/**
 * Sync read so the agent manager's launch filter and runtime permission seam always see the latest
 * owner toggle on the very next call.
 */
export function readConnectorAvailability(home: string): ConnectorAvailabilityRead {
  let raw: string;
  try {
    raw = readFileSync(connectorAvailabilityPath(home), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") {
      return { fileState: "missing", disabledByAgent: {} };
    }
    return {
      fileState: "unreadable",
      disabledByAgent: null,
      reason: "the file cannot be read",
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      fileState: "unreadable",
      disabledByAgent: null,
      reason: "the file is not JSON",
    };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      fileState: "unreadable",
      disabledByAgent: null,
      reason: "the file is not an object",
    };
  }
  const disabled = (parsed as { disabledByAgent?: unknown }).disabledByAgent;
  if (disabled === undefined || disabled === null) {
    return { fileState: "ok", disabledByAgent: {} };
  }
  if (typeof disabled !== "object" || Array.isArray(disabled)) {
    return {
      fileState: "unreadable",
      disabledByAgent: null,
      reason: "disabledByAgent is not a map",
    };
  }
  const map: Record<string, string[]> = {};
  for (const [agentId, value] of Object.entries(disabled)) {
    if (!SAFE_AGENT_ID.test(agentId) || !Array.isArray(value)) {
      return {
        fileState: "unreadable",
        disabledByAgent: null,
        reason: "an agent entry is invalid",
      };
    }
    const ids: string[] = [];
    for (const item of value) {
      if (typeof item !== "string" || !SAFE_CONNECTOR_ID.test(item)) {
        return {
          fileState: "unreadable",
          disabledByAgent: null,
          reason: "a connector id is invalid",
        };
      }
      if (!ids.includes(item)) ids.push(item);
    }
    if (ids.length > 0) map[agentId] = ids;
  }
  return { fileState: "ok", disabledByAgent: map };
}

export interface AgentConnectorAvailabilitySnapshot {
  fileState: ConnectorAvailabilityFileState;
  disabledConnectorIds: string[];
}

export function getAgentConnectorAvailability(
  home: string,
  agentId: string,
): AgentConnectorAvailabilitySnapshot {
  const read = readConnectorAvailability(home);
  if (read.fileState === "unreadable") {
    return { fileState: "unreadable", disabledConnectorIds: [] };
  }
  return {
    fileState: read.fileState,
    disabledConnectorIds: [...(read.disabledByAgent[agentId] ?? [])],
  };
}

/**
 * True when `connectorId` must be withheld from `agentId`. Fails closed (returns true) when the
 * availability file exists but cannot be read or understood.
 */
export function isConnectorDisabledForAgent(
  home: string,
  agentId: string | undefined,
  connectorId: string,
): boolean {
  const read = readConnectorAvailability(home);
  if (read.fileState === "unreadable") return true;
  if (!agentId) return false;
  const disabled = read.disabledByAgent[agentId];
  return Boolean(disabled && disabled.includes(connectorId));
}

export type SetConnectorAvailabilityResult =
  | { ok: true; snapshot: AgentConnectorAvailabilitySnapshot }
  | { ok: false; reason: "invalid" | "unreadable" | "write_failed" };

/**
 * Sets whether `connectorId` is available to `agentId`. An unreadable file is never overwritten.
 */
export function setAgentConnectorAvailability(
  home: string,
  agentId: string,
  connectorId: string,
  enabled: boolean,
): SetConnectorAvailabilityResult {
  if (!SAFE_AGENT_ID.test(agentId) || !SAFE_CONNECTOR_ID.test(connectorId)) {
    return { ok: false, reason: "invalid" };
  }
  const current = readConnectorAvailability(home);
  if (current.fileState === "unreadable") return { ok: false, reason: "unreadable" };
  const next: Record<string, string[]> = { ...current.disabledByAgent };
  const existing = new Set(next[agentId] ?? []);
  if (enabled) existing.delete(connectorId);
  else existing.add(connectorId);
  if (existing.size === 0) delete next[agentId];
  else next[agentId] = [...existing].sort();
  try {
    writePrivateFileAtomicSync(
      connectorAvailabilityPath(home),
      JSON.stringify({ version: 1, disabledByAgent: next }),
      { ownerOnlyAcl: true },
    );
  } catch {
    return { ok: false, reason: "write_failed" };
  }
  return {
    ok: true,
    snapshot: {
      fileState: "ok",
      disabledConnectorIds: next[agentId] ?? [],
    },
  };
}
