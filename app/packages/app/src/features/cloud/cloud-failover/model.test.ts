import { describe, expect, it, vi } from "vitest";
import type {
  CloudComputer,
  CloudWorkspaceConnection,
  CloudWorkspaceList,
} from "@getpaseo/protocol/cloud-workspaces";
import type { CloudWorkspacesClient } from "@/features/cloud/cloud-workspaces/client";

// The public entry re-exports the settings UI, which pulls React Native. This unit
// suite only needs the default-create picker.
vi.mock("@/features/cloud/cloud-workspaces", async () => {
  const { defaultCloudCreate } = await import("@/features/cloud/cloud-workspaces/defaults");
  return { defaultCloudCreate };
});

import { runCloudFailover } from "./model";
import type { CloudFailoverOutcome } from "./contract";

const running: CloudComputer = {
  id: "cloud-one",
  name: "Amble Cloud",
  projectId: "amble-cloud",
  revision: 3,
  status: "running",
  region: "test",
  sizeId: "small",
  storageGiB: 10,
  createdAt: "2026-11-04T00:00:00Z",
  updatedAt: "2026-11-04T00:00:00Z",
  lastActiveAt: null,
  activeTasks: 0,
  connectionReady: true,
  lastCheckpoint: null,
};

function listOf(
  computer: CloudComputer | null,
  fallbackEnabled: boolean | undefined = true,
): CloudWorkspaceList {
  return {
    computers: computer ? [computer] : [],
    usage: {
      periodStart: "2026-11-01T00:00:00Z",
      periodEnd: "2026-12-01T00:00:00Z",
      computeSeconds: 0,
      storageBytes: 0,
      estimatedCostCents: 0,
      reservedCents: 0,
      budgetCents: 2000,
      ...(fallbackEnabled === undefined ? {} : { fallbackEnabled }),
      asOf: "2026-11-04T00:00:00Z",
    },
  };
}

const offer = {
  serverId: "cloud-host-one",
  daemonPublicKeyB64: `${"A".repeat(43)}=`,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};

const invitation = {
  offer,
  token: "invitation-token",
  expiresAt: "2099-01-01T00:00:00Z",
} as unknown as Extract<CloudWorkspaceConnection, { invitation: unknown }>["invitation"];

function createClient(
  handler: (input: { action: string; [key: string]: unknown }) => Promise<unknown>,
) {
  return { request: vi.fn(handler) } as unknown as CloudWorkspacesClient & {
    request: ReturnType<typeof vi.fn>;
  };
}

function deps(
  client: CloudWorkspacesClient,
  overrides: {
    timeoutMs?: number;
    pollIntervalMs?: number;
    signal?: AbortSignal;
    onTick?: () => void;
  } = {},
) {
  let now = 0;
  const sleep = vi.fn(async (ms: number) => {
    now += ms;
    overrides.onTick?.();
  });
  const pairOffer = vi.fn(async (value: typeof offer) => value.serverId);
  return {
    client,
    signal: overrides.signal ?? new AbortController().signal,
    requestId: () => "request-id",
    pairOffer,
    now: () => now,
    sleep,
    pollIntervalMs: overrides.pollIntervalMs ?? 1_000,
    timeoutMs: overrides.timeoutMs ?? 10_000,
    get nowValue() {
      return now;
    },
  };
}

describe("runCloudFailover", () => {
  it("returns no-computer without starting anything", async () => {
    const client = createClient(async () => listOf(null));
    const result = await runCloudFailover(deps(client));
    expect(result).toMatchObject({ kind: "unavailable", code: "CLOUD_FALLBACK_NO_COMPUTER" });
  });

  describe("createIfMissing", () => {
    const catalog = {
      available: true,
      provider: "Fly.io",
      regions: [{ id: "ord", label: "Chicago" }],
      sizes: [{ id: "small", label: "Small", cpus: 1, memoryMiB: 4096, computeHourlyCents: 4 }],
      storageMonthlyCentsPerGiB: 15,
      minStorageGiB: 1,
      maxStorageGiB: 10,
      maxComputers: 1,
    };
    function clientFor(options: { budget: number | null; catalog?: unknown }) {
      let state: "none" | "stopped" | "running" = "none";
      const stopped = { ...running, status: "stopped" as const, connectionReady: false };
      const client = createClient(async (input) => {
        if (input.action === "list") {
          let selected: CloudComputer | null = running;
          if (state === "none") selected = null;
          else if (state === "stopped") selected = stopped;
          const base = listOf(selected);
          return { ...base, usage: { ...base.usage, budgetCents: options.budget } };
        }
        if (input.action === "catalog") return options.catalog ?? catalog;
        if (input.action === "create") {
          state = "stopped";
          return { computer: stopped };
        }
        if (input.action === "start") {
          state = "running";
          return { computer: { ...running } };
        }
        if (input.action === "connection") return { offer, expiresAt: "2099-01-01T00:00:00Z" };
        throw new Error(`unexpected ${input.action}`);
      });
      return client;
    }
    const actionsOf = (client: ReturnType<typeof clientFor>) =>
      client.request.mock.calls.map(([input]) => input.action);

    it("is off by default", async () => {
      const client = clientFor({ budget: 2000 });
      const result = await runCloudFailover(deps(client));
      expect(result).toMatchObject({ code: "CLOUD_FALLBACK_NO_COMPUTER" });
      expect(actionsOf(client)).toEqual(["list"]);
    });

    it("never creates without a spending limit", async () => {
      const client = clientFor({ budget: null });
      const result = await runCloudFailover({ ...deps(client), createIfMissing: true });
      expect(result).toMatchObject({ code: "CLOUD_FALLBACK_NO_COMPUTER" });
      expect(actionsOf(client)).toEqual(["list"]);
    });

    it("creates the reviewed default, starts it and connects", async () => {
      const client = clientFor({ budget: 2000 });
      const progress: string[] = [];
      const result = await runCloudFailover({
        ...deps(client),
        createIfMissing: true,
        onProgress: (p) => progress.push(p.phase),
      });
      expect(result).toMatchObject({ kind: "ready", serverId: "cloud-host-one" });
      const actions = actionsOf(client);
      expect(actions.indexOf("create")).toBeGreaterThan(-1);
      expect(actions.indexOf("create")).toBeLessThan(actions.indexOf("start"));
      expect(progress).toContain("creating");
    });

    it("falls back to no-computer when the catalog is unavailable", async () => {
      const client = clientFor({ budget: 2000, catalog: { ...catalog, available: false } });
      const result = await runCloudFailover({ ...deps(client), createIfMissing: true });
      expect(result).toMatchObject({ code: "CLOUD_FALLBACK_NO_COMPUTER" });
      expect(actionsOf(client)).not.toContain("create");
    });
  });

  it("does not start a computer after the owner turned fallback off", async () => {
    const stopped = { ...running, status: "stopped" as const, connectionReady: false };
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(stopped, false);
      throw new Error(`unexpected ${input.action}`);
    });
    const result = await runCloudFailover(deps(client));
    expect(result).toMatchObject({ kind: "unavailable", code: "CLOUD_FALLBACK_DISABLED" });
    expect(client.request.mock.calls.some(([request]) => request.action === "start")).toBe(false);
  });

  it("starts a stopped computer once, waits for readiness, then pairs the offer", async () => {
    const stopped = { ...running, status: "stopped" as const, connectionReady: false };
    let current: CloudComputer = stopped;
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(current);
      if (input.action === "start") {
        current = { ...current, status: "starting", revision: 4 };
        return { computer: current, operationId: "operation" };
      }
      if (input.action === "connection") {
        return { offer, expiresAt: "2099-01-01T00:00:00Z" };
      }
      throw new Error(`unexpected ${input.action}`);
    });
    const tick = vi.fn();
    const input = deps(client, {
      onTick: () => {
        tick();
        current = { ...running, revision: 5 };
      },
    });
    const result = await runCloudFailover(input);
    expect(result).toMatchObject({
      kind: "ready",
      computerId: running.id,
      serverId: offer.serverId,
    });
    expect(
      client.request.mock.calls.filter(([request]) => request.action === "start"),
    ).toHaveLength(1);
    expect(input.pairOffer).toHaveBeenCalledWith(offer);
  });

  it("does not start an already running computer", async () => {
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(running);
      if (input.action === "connection") return { offer, expiresAt: "2099-01-01T00:00:00Z" };
      throw new Error(`unexpected ${input.action}`);
    });
    const result = await runCloudFailover(deps(client));
    expect(result).toMatchObject({ kind: "ready" });
    expect(client.request.mock.calls.some(([request]) => request.action === "start")).toBe(false);
  });

  it("prefers a running computer over a stopped one", async () => {
    const stopped = { ...running, id: "cloud-two", status: "stopped" as const };
    const client = createClient(async (input) => {
      if (input.action === "list") return { ...listOf(running), computers: [stopped, running] };
      if (input.action === "connection") return { offer, expiresAt: "2099-01-01T00:00:00Z" };
      throw new Error(`unexpected ${input.action}`);
    });
    const result = await runCloudFailover(deps(client));
    expect(result).toMatchObject({ kind: "ready", computerId: running.id });
    expect(client.request.mock.calls.some(([request]) => request.action === "start")).toBe(false);
  });

  it("returns pairing-required for an owner invitation instead of pairing silently", async () => {
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(running);
      if (input.action === "connection") return { invitation, expiresAt: "2099-01-01T00:00:00Z" };
      throw new Error(`unexpected ${input.action}`);
    });
    const result = await runCloudFailover(deps(client));
    expect(result).toMatchObject({
      kind: "pairing-required",
      computerId: running.id,
      invitation,
    });
  });

  it("times out while the computer stays not-ready", async () => {
    const starting = { ...running, status: "starting" as const, connectionReady: false };
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(starting);
      throw new Error(`unexpected ${input.action}`);
    });
    const result = await runCloudFailover(
      deps(client, { timeoutMs: 3_000, pollIntervalMs: 1_000 }),
    );
    expect(result).toMatchObject({ kind: "unavailable", code: "CLOUD_FALLBACK_TIMEOUT" });
  });

  it("returns cancelled when the signal is aborted before a start", async () => {
    const stopped = { ...running, status: "stopped" as const, connectionReady: false };
    const controller = new AbortController();
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(stopped);
      throw new Error(`unexpected ${input.action}`);
    });
    controller.abort();
    const result = await runCloudFailover(deps(client, { signal: controller.signal }));
    expect(result).toEqual({ kind: "cancelled" });
  });

  it("returns cancelled when the signal is aborted during a wait", async () => {
    const starting = { ...running, status: "starting" as const, connectionReady: false };
    const controller = new AbortController();
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(starting);
      throw new Error(`unexpected ${input.action}`);
    });
    const input = deps(client, {
      signal: controller.signal,
      onTick: () => controller.abort(),
    });
    const result = await runCloudFailover(input);
    expect(result).toEqual({ kind: "cancelled" });
  });

  it("maps a start denial without retrying", async () => {
    const stopped = { ...running, status: "stopped" as const, connectionReady: false };
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(stopped);
      if (input.action === "start")
        throw Object.assign(new Error("denied"), { code: "CLOUD_ACCESS_DENIED" });
      throw new Error(`unexpected ${input.action}`);
    });
    const result = await runCloudFailover(deps(client));
    expect(result).toMatchObject({ kind: "unavailable", code: "CLOUD_FALLBACK_DENIED" });
    expect(
      client.request.mock.calls.filter(([request]) => request.action === "start"),
    ).toHaveLength(1);
  });

  it("maps a connection denial", async () => {
    const client = createClient(async (input) => {
      if (input.action === "list") return listOf(running);
      if (input.action === "connection")
        throw Object.assign(new Error("denied"), { code: "CLOUD_ACCESS_DENIED" });
      throw new Error(`unexpected ${input.action}`);
    });
    const result: CloudFailoverOutcome = await runCloudFailover(deps(client));
    expect(result).toMatchObject({ kind: "unavailable", code: "CLOUD_FALLBACK_DENIED" });
  });
});
