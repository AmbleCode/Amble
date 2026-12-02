import type { CloudCheckpointHostRequest } from "@getpaseo/protocol/cloud-workspace-checkpoints";
import { CloudCheckpointSessionResultSchema } from "@getpaseo/protocol/messages";
import type { CloudWorkspacesClient } from "./client";
import { CloudCheckpointClientError, createCloudCheckpointClient } from "./checkpoint-client";
import { openCloudCheckpointModel, type CloudCheckpointState } from "./checkpoint-model";

export interface CloudReturnWorkspace {
  workspaceId: string;
  projectId: string;
}

export interface CloudReturnSummary {
  status:
    | "returned"
    | "unchanged"
    | "conflicts"
    | "unavailable"
    | "unknown"
    | "cancelled"
    | "disabled";
  applied: number;
  conflicts: number;
  failed: number;
}

interface CloudReturnOptions {
  client: CloudWorkspacesClient;
  cloudComputerId: string;
  workspaces: readonly CloudReturnWorkspace[];
  request(input: CloudCheckpointHostRequest): Promise<unknown>;
  isCurrent(): boolean;
  signal: AbortSignal;
}

type CloudSwitchState = "enabled" | "disabled" | "unavailable" | "cancelled";

/** The Cloud switch must be on and the bound computer must still be the running primary. */
async function readCloudSwitch(
  options: CloudReturnOptions,
  current: () => boolean,
): Promise<CloudSwitchState> {
  const inventory = await options.client.request({ action: "list" }, options.signal);
  if (!current()) return "cancelled";
  if (inventory.usage.fallbackEnabled === false) return "disabled";
  const active = inventory.computers.filter(
    (computer) => computer.status !== "deleted" && computer.status !== "deleting",
  );
  const primary = active.find((computer) => computer.status === "running") ?? active[0];
  if (primary?.id !== options.cloudComputerId || primary.status !== "running") return "unavailable";
  return "enabled";
}

function addResult(summary: CloudReturnSummary, state: CloudCheckpointState) {
  const result = state.returnResult;
  summary.applied += result?.applied.length ?? 0;
  summary.conflicts += result?.conflicts.length ?? 0;
  summary.failed += result?.failed.length ?? 0;
  if (state.automaticReturn === "unavailable") summary.status = "unavailable";
  else if (summary.status !== "unavailable" && state.automaticReturn !== "idle")
    summary.status = state.automaticReturn;
}

/** Returns the workspace's final model state, or null when the attempt stopped being current. */
async function returnWorkspace(
  options: CloudReturnOptions,
  workspace: CloudReturnWorkspace,
  current: () => boolean,
): Promise<CloudCheckpointState | null> {
  const client = createCloudCheckpointClient({
    scope: { ...workspace, cloudComputerId: options.cloudComputerId },
    request: async (input) => {
      if (!current()) throw new Error("CLOUD_CHECKPOINT_DENIED");
      // Recheck the switch and destination immediately before filesystem writes.
      if (input.action === "return.sync" && (await readCloudSwitch(options, current)) !== "enabled")
        throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_DENIED", false);
      const reply = CloudCheckpointSessionResultSchema.parse(await options.request(input));
      if (!current() || reply.action !== input.action) throw new Error("CLOUD_CHECKPOINT_DENIED");
      return reply.data;
    },
  });
  const model = openCloudCheckpointModel(client);
  const abort = () => model.retire();
  options.signal.addEventListener("abort", abort, { once: true });
  try {
    await model.setActive(true);
    if (!current()) return null;
    if (model.getState().phase !== "ready")
      return { ...model.getState(), automaticReturn: "unavailable" };
    await model.syncLatestReturn();
    return current() ? model.getState() : null;
  } finally {
    options.signal.removeEventListener("abort", abort);
    model.retire();
  }
}

/** One reconnect attempt, existing bindings only. Never captures or obtains a grant. */
export async function returnCloudFiles(options: CloudReturnOptions): Promise<CloudReturnSummary> {
  const summary: CloudReturnSummary = { status: "unchanged", applied: 0, conflicts: 0, failed: 0 };
  const current = () => !options.signal.aborted && options.isCurrent();
  const cancelled = (): CloudReturnSummary => ({ ...summary, status: "cancelled" });
  if (!current()) return cancelled();
  try {
    const enabled = await readCloudSwitch(options, current);
    if (enabled !== "enabled") return { ...summary, status: enabled };
    if (!options.workspaces.length) return { ...summary, status: "unavailable" };
    for (const workspace of options.workspaces) {
      if (!current()) return cancelled();
      const state = await returnWorkspace(options, workspace, current);
      if (!state) return cancelled();
      addResult(summary, state);
      if (state.unknown) return { ...summary, status: "unknown" };
    }
    if (summary.conflicts || summary.failed) summary.status = "conflicts";
    else if (summary.status !== "unavailable" && summary.applied) summary.status = "returned";
    return summary;
  } catch {
    return { ...summary, status: current() ? "unavailable" : "cancelled" };
  }
}
