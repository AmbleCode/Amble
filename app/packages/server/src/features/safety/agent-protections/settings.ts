import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  AGENT_PROTECTION_KEYS,
  resolveAgentProtections,
  type AgentProtections,
  type AgentProtectionsGetRequest,
  type AgentProtectionsSetRequest,
} from "@getpaseo/protocol/agent-protections";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";

export const AGENT_PROTECTIONS_FILE = "agent-protections.json";

/** Used while the saved choice cannot be known: before the first read, or for a damaged file. */
const EVERY_PROTECTION_ON: Readonly<AgentProtections> = Object.freeze(
  resolveAgentProtections(Object.fromEntries(AGENT_PROTECTION_KEYS.map((key) => [key, true]))),
);

async function readDocument(home: string): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(
      await readFile(path.join(home, AGENT_PROTECTIONS_FILE), "utf8"),
    );
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { ...EVERY_PROTECTION_ON };
  } catch (error) {
    // No file means nothing was ever saved.
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? {} : { ...EVERY_PROTECTION_ON };
  }
}

const inForce = new Map<string, AgentProtections>();

function remember(home: string, document: Record<string, unknown>): AgentProtections {
  const protections = resolveAgentProtections(document);
  inForce.set(home, protections);
  return protections;
}

/** Reads the saved switches. No file means the defaults; a damaged one means every switch is on. */
export async function loadAgentProtections(home: string): Promise<AgentProtections> {
  return remember(home, await readDocument(home));
}

/** The switches in force for tool checks: every one on until the file has been read. */
export function currentAgentProtections(home: string): AgentProtections {
  return inForce.get(home) ?? EVERY_PROTECTION_ON;
}

const saves = new Map<string, Promise<unknown>>();

/** Applies the Owner's change, keeping keys this host does not know. Saves run one at a time. */
export function saveAgentProtections(
  home: string,
  changes: Partial<AgentProtections>,
): Promise<AgentProtections> {
  const save = (saves.get(home) ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      const document = { ...(await readDocument(home)), ...changes };
      await writeJsonFileAtomic(path.join(home, AGENT_PROTECTIONS_FILE), document);
      return remember(home, document);
    });
  saves.set(home, save);
  return save;
}

export interface AgentProtectionsSessionPorts {
  /** This computer's Amble home. The client never supplies or learns it. */
  home: string;
  /** Live owner authority, rechecked for every request. */
  canManage(): boolean;
  emit(message: SessionOutboundMessage): void;
}

/** The `agent.protections.*` seam. Owner only; no agent tool reaches it. */
export async function handleAgentProtectionsRequest(
  request: AgentProtectionsGetRequest | AgentProtectionsSetRequest,
  ports: AgentProtectionsSessionPorts,
): Promise<void> {
  const fail = (code: string, error: string) =>
    ports.emit({
      type: "rpc_error",
      payload: { requestId: request.requestId, requestType: request.type, code, error },
    });
  if (!ports.canManage()) {
    fail("permission_denied", "Agent protections require owner access to this computer.");
    return;
  }
  if (request.type === "agent.protections.get.request") {
    const protections = await loadAgentProtections(ports.home);
    ports.emit({
      type: "agent.protections.get.response",
      payload: { requestId: request.requestId, protections },
    });
    return;
  }
  try {
    const protections = await saveAgentProtections(ports.home, request.changes);
    ports.emit({
      type: "agent.protections.set.response",
      payload: { requestId: request.requestId, protections },
    });
  } catch {
    fail("agent_protections_save_failed", "Amble could not save the setting. Nothing changed.");
  }
}
