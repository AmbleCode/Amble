import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { listFixtureWorkspaces } from "./fixture";
import type { MachinePreflight, RouteKind } from "./model";

export const READINESS_TIMEOUT_MS = 12_000;

type Client = Pick<
  DaemonClient,
  "fetchWorkspaces" | "listAvailableProviders" | "getConnectionRoute"
>;
interface Snapshot {
  client: Client | null;
  clientGeneration: number;
  connectionStatus: string;
  activeConnection?: { type: string } | null;
}
interface ServerInfo {
  version?: string | null;
  platform?: MachinePreflight["platform"] | null;
  features?: { streamWholeDesktop?: boolean; remoteModels?: boolean };
}
export interface ReadinessSource {
  snapshot(serverId: string): Snapshot | null | undefined;
  serverInfo(serverId: string): ServerInfo | undefined;
}

/** Recheck the first computer when the slower computer finishes its read. */
export function machineReadGuard(source: ReadinessSource, serverId: string) {
  const snapshot = source.snapshot(serverId);
  const client = snapshot?.client;
  const generation = snapshot?.clientGeneration;
  return (machine: MachinePreflight): MachinePreflight => {
    const current = source.snapshot(serverId);
    if (
      client &&
      current?.connectionStatus === "online" &&
      current.client === client &&
      current.clientGeneration === generation
    )
      return machine;
    return {
      ...machine,
      online: false,
      version: null,
      route: "unknown",
      workspaceCount: null,
      availableProviderCount: null,
      desktopAdvertised: false,
      remoteModelsAdvertised: false,
    };
  };
}

/** Bound each read independently, so a stalled workspace list cannot hide provider results. */
function boundedRead<T>(
  read: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    };
    const finish = (value: T) => {
      cleanup();
      resolve(value);
    };
    const fail = (reason: unknown) => {
      cleanup();
      reject(reason);
    };
    const stop = () => {
      controller.abort();
      fail(new Error("READINESS_STOPPED"));
    };
    const timer = setTimeout(() => {
      controller.abort();
      fail(new Error("READINESS_TIMEOUT"));
    }, timeoutMs);
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    const task = Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new Error("READINESS_STOPPED");
      return read(controller.signal);
    });
    void task.then(finish, fail);
  });
}

export async function inspectMachine(
  source: ReadinessSource,
  serverId: string,
  alias: "A" | "B",
  signal: AbortSignal,
  timeoutMs = READINESS_TIMEOUT_MS,
): Promise<MachinePreflight> {
  const before = source.snapshot(serverId);
  const generation = before?.clientGeneration;
  const client = before?.connectionStatus === "online" ? before.client : null;
  const counts = client
    ? await readCounts(client, signal, timeoutMs)
    : { workspaceCount: null, availableProviderCount: null };
  if (signal.aborted) throw new Error("READINESS_STOPPED");
  const after = source.snapshot(serverId);
  const stable =
    !!client &&
    after?.connectionStatus === "online" &&
    after.client === client &&
    after.clientGeneration === generation;
  const info = source.serverInfo(serverId);
  const base: MachinePreflight = {
    alias,
    hostId: serverId,
    online: false,
    version: null,
    platform: info?.platform ?? "unknown",
    route: "unknown",
    workspaceCount: null,
    availableProviderCount: null,
    desktopAdvertised: false,
    remoteModelsAdvertised: false,
  };
  if (!stable) return base;
  return onlineMachine(base, client, after, info, counts);
}

async function readCounts(client: Client, signal: AbortSignal, timeoutMs: number) {
  const [workspaces, providers] = await Promise.allSettled([
    boundedRead(
      (readSignal) =>
        listFixtureWorkspaces({
          fetchWorkspaces: (input) => {
            if (readSignal.aborted) return Promise.reject(new Error("READINESS_STOPPED"));
            return client.fetchWorkspaces(input);
          },
        }),
      signal,
      timeoutMs,
    ),
    boundedRead(() => client.listAvailableProviders(), signal, timeoutMs),
  ]);
  return {
    workspaceCount: workspaces.status === "fulfilled" ? workspaces.value.entries.length : null,
    availableProviderCount:
      providers.status === "fulfilled" && !providers.value.error
        ? providers.value.providers.filter((provider) => provider.available && !provider.error)
            .length
        : null,
  };
}

function onlineMachine(
  base: MachinePreflight,
  client: Client,
  snapshot: Snapshot,
  info: ServerInfo | undefined,
  counts: { workspaceCount: number | null; availableProviderCount: number | null },
): MachinePreflight {
  const route = client.getConnectionRoute?.()?.type ?? snapshot.activeConnection?.type;
  const knownRoutes: RouteKind[] = [
    "directTcp",
    "directSocket",
    "directPipe",
    "remoteSsh",
    "relay",
  ];
  return {
    ...base,
    ...counts,
    online: true,
    version: info?.version ?? null,
    route: knownRoutes.find((kind) => kind === route) ?? "unknown",
    desktopAdvertised: info?.features?.streamWholeDesktop === true,
    remoteModelsAdvertised: info?.features?.remoteModels === true,
  };
}
