import type { QueryClient } from "@tanstack/react-query";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { readDaemonConfig } from "@/data/daemon-config";
import { fetchProvidersSnapshot } from "@/data/providers-snapshot";

/**
 * The IDs the host holds now. The host is asked at each creation: a list still loading, or read
 * before another device added a provider, would name a held ID as free, and a config patch merges
 * onto whatever holds it. Rejects when the host cannot say.
 *
 * The config it answers with replaces the cached one, so a provider found here shows as the host
 * holds it even if the app missed the change that added it.
 */
export async function readHeldProviderIds(input: {
  client: DaemonClient;
  queryClient: QueryClient;
  serverId: string;
}): Promise<Set<string>> {
  const { client, serverId } = input;
  const [config, { entries }] = await Promise.all([
    readDaemonConfig(input),
    // The app's client receives the list compacted; this is what expands it.
    fetchProvidersSnapshot({ client, serverId, cwd: null }),
  ]);
  return new Set([
    ...Object.keys(config.providers ?? {}),
    ...(entries ?? []).map((entry) => entry.provider),
  ]);
}
