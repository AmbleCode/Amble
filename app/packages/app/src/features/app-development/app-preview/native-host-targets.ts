import {
  NativePreviewDeviceSchema,
  NativePreviewRequirementSchema,
  NativePreviewTargetSchema,
  type NativePreviewDevice,
  type NativePreviewRequirement,
  type NativePreviewTarget,
} from "@getpaseo/protocol/native-preview-control";

type Control = (input: {
  workspaceId: string;
  action: Record<string, unknown>;
  previewId?: string;
}) => Promise<unknown>;

interface WorkspacePage {
  entries: Array<{
    id: string;
    projectId: string;
    projectDisplayName: string;
    name: string;
    title?: string | null;
    projectRootPath: string;
    workspaceDirectory?: string;
    archivingAt?: string | null;
    gitRuntime?: { currentBranch?: string | null } | null;
    project?: { projectKey?: string } | null;
  }>;
  pageInfo: { hasMore: boolean; nextCursor?: string | null };
}

interface HostRuntimeClient {
  getConnectionState?(): { status: string };
  getLastServerInfoMessage?(): {
    serverId?: string;
    platform?: string | null;
    permissions?: readonly string[];
    features?: Record<string, boolean | undefined>;
  } | null;
  fetchWorkspaces?(input: { page: { limit: number; cursor?: string } }): Promise<WorkspacePage>;
  nativePreview?: { control?: Control };
}

export interface ConnectedNativeRuntime {
  getHosts(): ReadonlyArray<{ serverId: string; label: string }>;
  getClient(serverId: string): HostRuntimeClient | null;
}

export interface ConnectedNativeSource {
  serverId: string;
  workspaceId: string;
  projectId: string;
  projectKey: string | null;
  branch?: string | null;
}

export interface ConnectedNativeTarget {
  hostServerId: string;
  hostLabel: string;
  hostPlatform: string | null;
  workspaceId: string;
  projectId: string;
  target: NativePreviewTarget;
  requirements: NativePreviewRequirement[];
}

export interface ConnectedHostDevices {
  serverId: string;
  label: string;
  platform: string | null;
  devices: NativePreviewDevice[];
}

export interface ConnectedNativeDiscovery {
  targets: ConnectedNativeTarget[];
  hostDevices: ConnectedHostDevices[];
  connectedMac: boolean;
}

const EMPTY_DISCOVERY: ConnectedNativeDiscovery = {
  targets: [],
  hostDevices: [],
  connectedMac: false,
};
export const EMPTY_CONNECTED_NATIVE_DISCOVERY = EMPTY_DISCOVERY;

function resultOf(value: unknown) {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as { result?: unknown; payload?: { result?: unknown } };
  const result = candidate.payload?.result ?? candidate.result ?? value;
  return result && typeof result === "object" ? (result as Record<string, unknown>) : undefined;
}

function readableControl(client: HostRuntimeClient): Control | null {
  const control = client.nativePreview?.control;
  return typeof control === "function" ? control : null;
}

function usableHost(client: HostRuntimeClient | null, serverId: string) {
  const info = client?.getLastServerInfoMessage?.();
  if (
    !client ||
    !info ||
    info.serverId !== serverId ||
    client.getConnectionState?.().status !== "connected" ||
    info.features?.nativePreviewTabs !== true ||
    !info.permissions?.includes("workspace.read") ||
    !info.permissions.includes("workspace.write")
  )
    return null;
  return info;
}

async function hostWorkspaces(client: HostRuntimeClient): Promise<WorkspacePage["entries"]> {
  if (typeof client.fetchWorkspaces !== "function") return [];
  const workspaces: WorkspacePage["entries"] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const response = await client.fetchWorkspaces({
      page: { limit: 200, ...(cursor ? { cursor } : {}) },
    });
    workspaces.push(...response.entries);
    if (!response.pageInfo.hasMore) return workspaces;
    if (!response.pageInfo.nextCursor) return [];
    cursor = response.pageInfo.nextCursor;
  }
  return [];
}

function matchingWorkspace(workspaces: WorkspacePage["entries"], source: ConnectedNativeSource) {
  if (!source.projectKey) return null;
  const matches = workspaces.filter(
    (workspace) => !workspace.archivingAt && workspace.project?.projectKey === source.projectKey,
  );
  if (!matches.length) return null;
  const score = (workspace: WorkspacePage["entries"][number]) =>
    (source.branch && workspace.gitRuntime?.currentBranch === source.branch ? 2 : 0) +
    (workspace.gitRuntime?.currentBranch ? 1 : 0);
  return [...matches].sort((first, second) => score(second) - score(first))[0] ?? null;
}

async function readHostDevices(
  control: Control,
  workspaceId: string,
): Promise<NativePreviewDevice[]> {
  try {
    const result = resultOf(await control({ workspaceId, action: { kind: "devices" } }));
    if (result?.ok !== true || !Array.isArray(result.devices)) return [];
    return result.devices
      .map((device) => NativePreviewDeviceSchema.safeParse(device))
      .filter((parsed) => parsed.success)
      .map((parsed) => parsed.data)
      .slice(0, 32);
  } catch {
    return [];
  }
}

async function hostTargets(
  control: Control,
  workspaceId: string,
  features: Record<string, boolean | undefined>,
): Promise<{ targets: NativePreviewTarget[]; requirements: NativePreviewRequirement[] }> {
  const action: Record<string, unknown> = { kind: "inspect" };
  if (features.nativeProjectSetup === true) action.includeProjectSetup = true;
  if (features.nativeWatchPreview === true) action.includeWatchos = true;
  if (features.nativeWearPreview === true) action.includeWearos = true;
  if (features.nativeFlutter === true) action.includeFlutter = true;
  try {
    const result = resultOf(await control({ workspaceId, action }));
    if (result?.ok !== true) return { targets: [], requirements: [] };
    const inventory = result.inventory as { targets?: unknown; requirements?: unknown } | undefined;
    const targets = Array.isArray(inventory?.targets)
      ? inventory.targets
          .map((target) => NativePreviewTargetSchema.safeParse(target))
          .filter((parsed) => parsed.success)
          .map((parsed) => parsed.data)
          .slice(0, 32)
      : [];
    const requirements = Array.isArray(inventory?.requirements)
      ? inventory.requirements
          .map((requirement) => NativePreviewRequirementSchema.safeParse(requirement))
          .filter((parsed) => parsed.success)
          .map((parsed) => parsed.data)
          .slice(0, 32)
      : [];
    return { targets, requirements };
  } catch {
    return { targets: [], requirements: [] };
  }
}

/**
 * Finds native preview targets on the other connected computers. A computer offers its
 * installed simulators/emulators and the native targets in a workspace holding the same
 * project. Discovery is read-only; starting a remote target uses the existing
 * connected-build source sync and that computer's own native preview owner.
 */
interface HostDiscovery {
  targets: ConnectedNativeTarget[];
  device?: ConnectedHostDevices;
  connectedMac: boolean;
}

function hostTargetEntries(input: {
  host: { serverId: string; label: string };
  platform: string | null;
  workspaceId: string;
  projectId: string;
  targets: NativePreviewTarget[];
  requirements: NativePreviewRequirement[];
}): ConnectedNativeTarget[] {
  const { host, platform, workspaceId, projectId, targets, requirements } = input;
  return targets.flatMap((target) => {
    const apple = target.platform === "ios" || target.platform === "watchos";
    if (apple && platform !== null && platform !== "macos") return [];
    return [
      {
        hostServerId: host.serverId,
        hostLabel: host.label,
        hostPlatform: platform,
        workspaceId,
        projectId,
        target,
        requirements: requirements.filter(
          (item) => !item.platform || item.platform === target.platform,
        ),
      },
    ];
  });
}

async function hostDeviceEntry(input: {
  control: Control;
  host: { serverId: string; label: string };
  platform: string | null;
  workspaces: WorkspacePage["entries"];
  enabled: boolean;
}): Promise<ConnectedHostDevices | undefined> {
  const { control, host, platform, workspaces, enabled } = input;
  const anchor = workspaces.find((workspace) => !workspace.archivingAt);
  const devices =
    enabled && anchor
      ? await readHostDevices(control, anchor.id)
      : platform === "macos"
        ? []
        : undefined;
  if (!devices) return undefined;
  return { serverId: host.serverId, label: host.label, platform, devices };
}

async function discoverHost(input: {
  host: { serverId: string; label: string };
  runtime: ConnectedNativeRuntime;
  source: ConnectedNativeSource;
  sourceCanSync: boolean;
  signal?: AbortSignal;
}): Promise<HostDiscovery | null> {
  const { host, runtime, source, sourceCanSync, signal } = input;
  const client = runtime.getClient(host.serverId);
  const info = usableHost(client, host.serverId);
  if (!client || !info) return null;
  const platform = info.platform ?? null;
  const control = readableControl(client);
  if (!control) return null;
  let workspaces: WorkspacePage["entries"];
  try {
    workspaces = await hostWorkspaces(client);
  } catch {
    return null;
  }
  if (signal?.aborted) return null;
  const device = await hostDeviceEntry({
    control,
    host,
    platform,
    workspaces,
    enabled: info.features?.nativePreviewHostDevices === true,
  });
  let targets: ConnectedNativeTarget[] = [];
  const canSync = sourceCanSync && info.features?.connectedBuild === true;
  const match = canSync ? matchingWorkspace(workspaces, source) : null;
  if (match) {
    const inventory = await hostTargets(control, match.id, info.features ?? {});
    if (signal?.aborted) return null;
    targets = hostTargetEntries({
      host,
      platform,
      workspaceId: match.id,
      projectId: match.projectId,
      ...inventory,
    });
  }
  return { targets, ...(device ? { device } : {}), connectedMac: platform === "macos" };
}

export async function discoverConnectedNativeHosts(input: {
  runtime: ConnectedNativeRuntime | null | undefined;
  source: ConnectedNativeSource;
  signal?: AbortSignal;
}): Promise<ConnectedNativeDiscovery> {
  const runtime = input.runtime;
  if (!runtime) return EMPTY_DISCOVERY;
  const sourceCanSync =
    runtime.getClient(input.source.serverId)?.getLastServerInfoMessage?.()?.features
      ?.connectedBuild === true;
  const targets: ConnectedNativeTarget[] = [];
  const hostDevices: ConnectedHostDevices[] = [];
  let connectedMac = false;
  for (const host of runtime.getHosts()) {
    if (input.signal?.aborted) return EMPTY_DISCOVERY;
    if (host.serverId === input.source.serverId) continue;
    const found = await discoverHost({
      host,
      runtime,
      source: input.source,
      sourceCanSync,
      signal: input.signal,
    });
    if (!found) continue;
    targets.push(...found.targets);
    if (found.device) hostDevices.push(found.device);
    connectedMac ||= found.connectedMac;
  }
  return { targets, hostDevices, connectedMac };
}
