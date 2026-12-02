import { randomUUID } from "expo-crypto";
import type {
  CloudCheckpointHostRequest,
  CloudProjectSyncReport,
} from "@getpaseo/protocol/cloud-workspace-checkpoints";
import { CloudCheckpointSessionResultSchema } from "@getpaseo/protocol/messages";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import type { CloudWorkspacesClient } from "./client";
import { createCloudCheckpointClient } from "./checkpoint-client";

/** Matches the host's PROJECT_SYNC_DEFAULTS; the host re-validates every enable. */
export const CLOUD_PROJECT_SYNC_DEFAULTS = Object.freeze({
  projects: 5,
  recentMs: 30 * 86_400_000,
});

export interface CloudProjectSyncWorkspace {
  workspaceId: string;
  projectId: string;
}

export interface CloudProjectSyncOutcome {
  status: "enabled" | "disabled" | "partial" | "unsupported" | "cancelled";
  /** Host reports, keyed by workspace. Never derived from the request alone. */
  reports: Record<string, CloudProjectSyncReport>;
  failed: string[];
}

type WorkspaceCandidate = Pick<
  WorkspaceDescriptor,
  "id" | "projectId" | "lastUserMessageAt" | "createdAt" | "archivingAt" | "background"
>;

/**
 * Default switch-on selection. Replace this function when per-project choices ship.
 * The client has no "last opened" time; the last message sent in a workspace (or its
 * creation) stands in. One workspace per project, most recent first.
 */
export function selectCloudProjectSyncWorkspaces(
  workspaces: Iterable<WorkspaceCandidate>,
  now: number = Date.now(),
): CloudProjectSyncWorkspace[] {
  const cutoff = now - CLOUD_PROJECT_SYNC_DEFAULTS.recentMs;
  const latest = new Map<string, { workspaceId: string; at: number }>();
  for (const workspace of workspaces) {
    if (workspace.archivingAt || workspace.background || !workspace.projectId) continue;
    const at = (workspace.lastUserMessageAt ?? workspace.createdAt)?.getTime();
    if (at === undefined || Number.isNaN(at) || at < cutoff) continue;
    const previous = latest.get(workspace.projectId);
    if (!previous || at > previous.at)
      latest.set(workspace.projectId, { workspaceId: workspace.id, at });
  }
  return [...latest.entries()]
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, CLOUD_PROJECT_SYNC_DEFAULTS.projects)
    .map(([projectId, { workspaceId }]) => ({ workspaceId, projectId }));
}

interface CloudProjectSyncSourceOptions {
  cloudComputerId: string;
  workspaces: readonly CloudProjectSyncWorkspace[];
  request(input: CloudCheckpointHostRequest): Promise<unknown>;
  isCurrent(): boolean;
  signal?: AbortSignal;
}

interface CloudProjectSyncOptions extends CloudProjectSyncSourceOptions {
  sourceHostId: string;
  client: CloudWorkspacesClient;
}

function scopedClient(
  options: CloudProjectSyncSourceOptions,
  workspace: CloudProjectSyncWorkspace,
) {
  return createCloudCheckpointClient({
    scope: { ...workspace, cloudComputerId: options.cloudComputerId },
    request: async (input) => {
      if (!options.isCurrent() || options.signal?.aborted)
        throw new Error("CLOUD_CHECKPOINT_DENIED");
      const reply = CloudCheckpointSessionResultSchema.parse(await options.request(input));
      if (reply.action !== input.action) throw new Error("CLOUD_CHECKPOINT_DENIED");
      return reply.data;
    },
  });
}

function settle(
  outcome: CloudProjectSyncOutcome,
  total: number,
  done: CloudProjectSyncOutcome["status"],
): CloudProjectSyncOutcome {
  if (!outcome.failed.length) return { ...outcome, status: done };
  return { ...outcome, status: outcome.failed.length === total ? "unsupported" : "partial" };
}

/**
 * Switch-on: one host consent per selected workspace. The control service issues the
 * binding; the host creates the consent against that live binding and its own registry.
 */
export async function enableCloudProjectSync(
  options: CloudProjectSyncOptions,
): Promise<CloudProjectSyncOutcome> {
  const outcome: CloudProjectSyncOutcome = { status: "enabled", reports: {}, failed: [] };
  if (!options.isCurrent() || options.signal?.aborted) return { ...outcome, status: "cancelled" };
  if (options.workspaces.length) {
    try {
      // Account-authenticated, read-only discovery through the existing transport.
      // A missing/denied/malformed route never authorizes a binding mutation.
      await options.client.request({ action: "checkpoint-grants" }, options.signal);
    } catch {
      return {
        ...outcome,
        status: !options.isCurrent() || options.signal?.aborted ? "cancelled" : "unsupported",
        failed: options.workspaces.map((workspace) => workspace.workspaceId),
      };
    }
  }
  for (const workspace of options.workspaces) {
    if (!options.isCurrent() || options.signal?.aborted) return { ...outcome, status: "cancelled" };
    try {
      const binding = await options.client.request(
        {
          action: "checkpoint-binding",
          id: options.cloudComputerId,
          requestId: randomUUID(),
          input: {
            sourceHostId: options.sourceHostId,
            localWorkspaceId: workspace.workspaceId,
            localProjectId: workspace.projectId,
            automaticSync: true,
          },
        },
        options.signal,
      );
      if (Date.parse(binding.expiresAt) <= Date.now()) throw new Error("expired");
      // A plain ten-minute ticket proves the live account but is not a durable grant;
      // the host refuses it for sync.control enable. Do not claim it enabled.
      if (!binding.automaticSync) throw new Error("NO_AUTOMATIC_SYNC_GRANT");
      const scoped = scopedClient(options, workspace);
      // The private token goes straight to the authenticated host port and is not kept.
      await scoped.request({
        action: "bind",
        workspaceId: workspace.workspaceId,
        cloudComputerId: options.cloudComputerId,
        input: { bindingToken: binding.bindingToken },
      });
      outcome.reports[workspace.workspaceId] = await scoped.request({
        action: "sync.control",
        workspaceId: workspace.workspaceId,
        cloudComputerId: options.cloudComputerId,
        input: { operation: "enable" },
      });
    } catch {
      outcome.failed.push(workspace.workspaceId);
    }
  }
  return settle(outcome, options.workspaces.length, "enabled");
}

/** Switch-off: ends each workspace's consent for this cloud computer. Needs no binding. */
export async function disableCloudProjectSync(
  options: CloudProjectSyncSourceOptions,
): Promise<CloudProjectSyncOutcome> {
  const outcome: CloudProjectSyncOutcome = { status: "disabled", reports: {}, failed: [] };
  for (const workspace of options.workspaces) {
    if (!options.isCurrent() || options.signal?.aborted) return { ...outcome, status: "cancelled" };
    try {
      outcome.reports[workspace.workspaceId] = await scopedClient(options, workspace).request({
        action: "sync.control",
        workspaceId: workspace.workspaceId,
        cloudComputerId: options.cloudComputerId,
        input: { operation: "disable" },
      });
    } catch {
      outcome.failed.push(workspace.workspaceId);
    }
  }
  return settle(outcome, options.workspaces.length, "disabled");
}

/**
 * Runtime binding for the Cloud switch on this computer. Gated on the source host's
 * `cloudProjectSync` feature; an older host gets no request and reports unsupported.
 */
export async function setCloudProjectSyncForSource(input: {
  enabled: boolean;
  sourceServerId: string;
  cloudComputerId: string;
  client: CloudWorkspacesClient;
  isCurrent(): boolean;
  signal?: AbortSignal;
}): Promise<CloudProjectSyncOutcome> {
  // Loaded on demand: the Cloud settings panel imports this module on every platform,
  // and the runtime store is heavy (and browser screens in tests must not pull it in).
  const [{ getHostRuntimeStore }, { useSessionStore }, { selectHostFeature }] = await Promise.all([
    import("@/runtime/host-runtime"),
    import("@/stores/session-store"),
    import("@/runtime/host-features"),
  ]);
  const runtime = getHostRuntimeStore();
  const source = runtime.getClient(input.sourceServerId);
  const session = useSessionStore.getState().sessions[input.sourceServerId];
  const supported = () =>
    selectHostFeature(useSessionStore.getState(), input.sourceServerId, "cloudProjectSync");
  if (!source || !session?.workspaces || !supported())
    return { status: "unsupported", reports: {}, failed: [] };
  const all = [...session.workspaces.values()];
  const workspaces = input.enabled
    ? selectCloudProjectSyncWorkspaces(all)
    : all
        .filter((workspace) => !workspace.archivingAt && workspace.projectId)
        .map((workspace) => ({ workspaceId: workspace.id, projectId: workspace.projectId }));
  const current = () =>
    input.isCurrent() && supported() && runtime.getClient(input.sourceServerId) === source;
  const options = {
    sourceHostId: input.sourceServerId,
    cloudComputerId: input.cloudComputerId,
    client: input.client,
    workspaces,
    isCurrent: current,
    signal: input.signal,
    request: (request: CloudCheckpointHostRequest) => source.cloudCheckpoint(request),
  };
  return input.enabled ? enableCloudProjectSync(options) : disableCloudProjectSync(options);
}
