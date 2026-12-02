// Measurement harness for the remote provider-toggle freeze. It drives the real
// push router, snapshot fetch and content-hash cache against a simulated host and
// counts the work one remote toggle causes. Counts, not wall-clock, are asserted.
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { compactProviderSnapshot } from "@getpaseo/protocol/provider-snapshot-codec";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { afterEach, describe, expect, it } from "vitest";
import { applyProvidersSnapshotUpdate } from "./push-router";
import { createProviderSnapshotCache } from "./provider-snapshot-cache";
import { replaceProviderSnapshotIcons } from "@/data/provider-icons";
import { fetchProvidersSnapshot, providersSnapshotQueryKey } from "@/data/providers-snapshot";
import {
  AGENT_COMMANDS_INVALIDATION_DELAY_MS,
  sessionAgentCommandsQueryKey,
} from "@/hooks/agent-commands-query";

let runCounter = 0;
let SERVER = "load-host";
const ICON = `<svg xmlns="http://www.w3.org/2000/svg">${"<path d='M0 0h24v24H0z'/>".repeat(
  40,
)}</svg>`;

function createStorage() {
  const values = new Map<string, string>();
  return {
    async getItem(key: string) {
      return values.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      values.set(key, value);
    },
    async removeItem(key: string) {
      values.delete(key);
    },
    async getAllKeys() {
      return [...values.keys()];
    },
    async multiGet(keys: readonly string[]) {
      return keys.map((key) => [key, values.get(key) ?? null] as const);
    },
    async multiRemove(keys: readonly string[]) {
      for (const key of keys) values.delete(key);
    },
  };
}

function buildEntries(models: number, version: number): ProviderSnapshotEntry[] {
  const providers = 12;
  return Array.from({ length: providers }, (_, p) => ({
    provider: `provider-${p}`,
    status: "ready" as const,
    // The toggled provider flips with each version so every version has a new hash.
    enabled: p === 0 ? version % 2 === 0 : true,
    iconSvg: ICON,
    models: Array.from({ length: Math.ceil(models / providers) }, (_m, m) => ({
      provider: `provider-${p}`,
      id: `model-${p}-${m}`,
      label: `Model ${p}-${m} (v${p === 0 ? version : 0})`,
      description: "A representative model description for the catalog. ".repeat(3),
      thinkingOptions: [{ id: "low", label: "Low" }],
    })),
  }));
}

interface Measurement {
  getProvidersSnapshot: number;
  fullBodies: number;
  listCommands: number;
}

async function runToggles(input: {
  agents: number;
  scopes: number;
  models: number;
  toggles: number;
  announcementsPerToggle: number;
}): Promise<Measurement & { cpuMs: number }> {
  runCounter += 1;
  SERVER = `load-host-${runCounter}`;
  const queryClient = new QueryClient();
  const cache = createProviderSnapshotCache(createStorage());
  let version = 0;
  const measurement: Measurement = { getProvidersSnapshot: 0, fullBodies: 0, listCommands: 0 };
  const hashOf = (v: number) => `hash-${v}`;
  const client = {
    async getProvidersSnapshot(options: { cwd?: string; ifNoneMatch?: string }) {
      measurement.getProvidersSnapshot += 1;
      const hash = hashOf(version);
      if (options.ifNoneMatch === hash) {
        return {
          requestId: "r",
          entries: [],
          snapshotHash: hash,
          notModified: true as const,
          generatedAt: "2026-10-29T00:00:00.000Z",
          ...(options.cwd ? { cwd: options.cwd } : {}),
        };
      }
      measurement.fullBodies += 1;
      return {
        requestId: "r",
        entries: [],
        snapshotHash: hash,
        generatedAt: "2026-10-29T00:00:00.000Z",
        compactSnapshot: compactProviderSnapshot(buildEntries(input.models, version)),
        ...(options.cwd ? { cwd: options.cwd } : {}),
      };
    },
  };
  const cwds: Array<string | null> = [
    null,
    ...Array.from({ length: input.scopes }, (_, i) => `/repo-${i}`),
  ];
  const unsubscribers: Array<() => void> = [];
  for (const cwd of cwds) {
    const observer = new QueryObserver(queryClient, {
      queryKey: providersSnapshotQueryKey(SERVER, cwd),
      staleTime: Infinity,
      structuralSharing: false,
      queryFn: ({ signal }) =>
        fetchProvidersSnapshot({ client, serverId: SERVER, cwd, queryClient, cache, signal }),
    });
    unsubscribers.push(observer.subscribe(() => {}));
  }
  for (let a = 0; a < input.agents; a += 1) {
    const observer = new QueryObserver(queryClient, {
      queryKey: sessionAgentCommandsQueryKey({ serverId: SERVER, agentId: `agent-${a}` }),
      staleTime: 60_000,
      queryFn: async () => {
        measurement.listCommands += 1;
        return [];
      },
    });
    unsubscribers.push(observer.subscribe(() => {}));
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  measurement.getProvidersSnapshot = 0;
  measurement.fullBodies = 0;
  measurement.listCommands = 0;

  const cpuStart = process.cpuUsage();
  for (let toggle = 0; toggle < input.toggles; toggle += 1) {
    for (let step = 0; step < input.announcementsPerToggle; step += 1) {
      version += 1;
      // The host publishes one hash-only announcement per known scope for every transition.
      await Promise.all(
        cwds.map((cwd) =>
          applyProvidersSnapshotUpdate({
            client,
            queryClient,
            serverId: SERVER,
            message: {
              type: "providers_snapshot_update",
              payload: {
                entries: [],
                snapshotHash: hashOf(version),
                generatedAt: "2026-10-29T00:00:00.000Z",
                ...(cwd ? { cwd } : {}),
              },
            },
          } as never),
        ),
      );
    }
  }
  await new Promise((resolve) => setTimeout(resolve, AGENT_COMMANDS_INVALIDATION_DELAY_MS + 150));
  const cpu = process.cpuUsage(cpuStart);
  for (const unsubscribe of unsubscribers) unsubscribe();
  queryClient.clear();
  replaceProviderSnapshotIcons(SERVER, []);
  return { ...measurement, cpuMs: (cpu.user + cpu.system) / 1000 };
}

describe("remote provider toggle load", () => {
  afterEach(() => replaceProviderSnapshotIcons(SERVER, []));

  it("keeps open-agent command requests independent of scopes and announcements", async () => {
    const result = await runToggles({
      agents: 20,
      scopes: 6,
      models: 200,
      toggles: 3,
      announcementsPerToggle: 2,
    });
    // A burst is one or two refetch rounds per open agent, not agents x scopes x transitions
    // (840 before the coalescing).
    expect(result.listCommands).toBeLessThanOrEqual(40);
    // Catalog content is still fetched once per distinct hash, never per scope.
    expect(result.fullBodies).toBeLessThanOrEqual(6);
  }, 60_000);

  it.skipIf(!process.env.TOGGLE_LOAD_OUT)(
    "reports per-toggle work",
    async () => {
      const rows: Array<Record<string, number>> = [];
      for (const agents of [0, 10, 40]) {
        for (const models of [100, 400]) {
          const result = await runToggles({
            agents,
            scopes: 6,
            models,
            toggles: 3,
            announcementsPerToggle: 2,
          });
          rows.push({ agents, models, ...result });
        }
      }
      (await import("node:fs")).writeFileSync(
        process.env.TOGGLE_LOAD_OUT!,
        JSON.stringify(rows, null, 1),
      );
      expect(rows.length).toBe(6);
    },
    120_000,
  );
});
