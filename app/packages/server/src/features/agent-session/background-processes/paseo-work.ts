import { createHash, randomUUID } from "node:crypto";
import type { BackgroundProcessesSnapshot } from "@getpaseo/protocol/background-processes";
import { backgroundDisplayLabel, knownCommandName } from "./labels.js";

/**
 * Amble layer over the background work inventory (`agent.background_work.*`).
 *
 * The inventory owns discovery, the live inventory, the provider stop and the panel, including shell
 * command text, which Amble no longer redacts. Amble keeps only the `agent.background_processes.*`
 * projection that previous releases still request; that projection keeps its restricted labels.
 */

export interface PaseoBackgroundWorkItem {
  id: string;
  kind: string;
  description: string | null;
  command?: string;
  canStop?: boolean;
  startedAt: string;
  stopToken?: string;
}

// Public ids are derived with a process-local salt so provider task ids are never serialized.
const salt = randomUUID();
const publicId = (agentId: string, itemId: string) =>
  createHash("sha256").update(`${salt}\0${agentId}\0${itemId}`).digest("hex").slice(0, 32);

export interface CompatObservation {
  snapshot: BackgroundProcessesSnapshot;
  byPublicId: Map<string, PaseoBackgroundWorkItem>;
}

/**
 * Compatibility projection for `agent.background_processes.request`. Only shells are listed.
 * Codex terminals are inspection-only here: their reusable process id cannot be matched to a run
 * atomically, so the stricter stop policy of the previous release is kept for this request pair.
 */
export function observeBackgroundProcesses(input: {
  agentId: string;
  provider: string;
  items: readonly PaseoBackgroundWorkItem[];
}): CompatObservation {
  const shells = input.items.filter((item) => item.kind === "shell").slice(0, 100);
  const byPublicId = new Map<string, PaseoBackgroundWorkItem>();
  const items = shells.map((item) => {
    const id = publicId(input.agentId, item.id);
    byPublicId.set(id, item);
    return {
      id,
      label: backgroundDisplayLabel(knownCommandName(item.command) ?? "Shell command", id),
      canStop: item.canStop === true && Boolean(item.stopToken) && input.provider !== "codex",
    };
  });
  const revision = createHash("sha256")
    .update(JSON.stringify(items.map((item) => [item.id, item.canStop])))
    .digest("hex")
    .slice(0, 32);
  return { snapshot: { state: "ready", revision, items }, byPublicId };
}
