import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProviderPoolRequestSchema } from "@getpaseo/protocol/credential-pool";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { rankConnections, type RankedConnection } from "./ranking.js";
import { CredentialPoolRuntime } from "./runtime.js";
import { CredentialPoolService } from "./service.js";
import type { PoolStrategy, PooledCredential } from "./types.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "pool-start-room-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function connection(id: string, priority: number): RankedConnection {
  return {
    connectionId: id,
    entry: { provider: "anthropic", priority, authType: "oauth" } as PooledCredential,
  };
}

function order(room: Record<string, number>, strategy: PoolStrategy = "fill_first") {
  return rankConnections({
    connections: ["a", "b", "c", "d"].map((id, index) => connection(id, index)),
    currentId: "",
    strategyOf: () => strategy,
    roomOf: (id) => room[id],
  });
}

describe("ranking by room", () => {
  it("puts the account with the most room first and full accounts last", () => {
    expect(order({ a: 0, b: 20, c: 90, d: 55 })).toEqual(["c", "d", "b", "a"]);
  });

  it("keeps an account whose usage is unknown in its saved place", () => {
    expect(order({ b: 20, d: 80 })).toEqual(["a", "d", "c", "b"]);
  });

  it("is the saved order when nothing is known, and ties keep it", () => {
    expect(order({})).toEqual(["a", "b", "c", "d"]);
    expect(order({ a: 50, b: 50, c: 50, d: 50 })).toEqual(["a", "b", "c", "d"]);
  });

  it("leaves a rotation the person chose alone", () => {
    expect(order({ a: 0, d: 100 }, "round_robin")).toEqual(["a", "b", "c", "d"]);
  });
});

function setup(usage: (token: string) => number | null) {
  const providers: Record<string, Record<string, unknown>> = {};
  const asked: string[] = [];
  const usageFetch = (async (_url: unknown, init?: RequestInit) => {
    const token = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "") ?? "";
    asked.push(token);
    const used = usage(token);
    if (used === null) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify({ five_hour: { utilization: used } }), { status: 200 });
  }) as typeof globalThis.fetch;
  const runtime = new CredentialPoolRuntime({
    home: path.join(dir, "pool"),
    paseoHome: dir,
    store: {
      get: () => ({ providers }) as unknown as MutableDaemonConfig,
      patch: (patch: MutableDaemonConfigPatch) => {
        for (const [id, value] of Object.entries(patch.providers ?? {}))
          providers[id] = { ...providers[id], ...(value as Record<string, unknown>) };
        for (const id of patch.removeProviders ?? []) delete providers[id];
        return { providers } as unknown as MutableDaemonConfig;
      },
    },
    logger: { warn: () => undefined, debug: () => undefined },
    fetch: async () => {
      throw new Error("unexpected token request");
    },
    profileFetch: async () => ({ status: 404, headers: { get: () => null }, text: async () => "" }),
    usageFetch,
    env: {},
    homeDir: path.join(dir, "nohome"),
  });
  const ids = ["first", "second", "third"].map((name) => {
    const { entry } = runtime.pool.addEntry({
      provider: "anthropic",
      label: name,
      authType: "oauth",
      source: "manual:oauth",
      accessToken: `${name}-token`,
      refreshToken: `${name}-refresh`,
    });
    return `cli-account-pool-${entry.id}`;
  });
  runtime.projectNow();
  const service = new CredentialPoolService({ runtime });
  const list = async () => {
    const message = ProviderPoolRequestSchema.parse({
      type: "provider.pool.request",
      requestId: "r1",
      operation: "list",
    });
    return (await service.handle(message)).payload.startOrder;
  };
  return { ids, list, asked, runtime, providers };
}

describe("the order a new chat starts in", () => {
  it("starts on the account with the most room", async () => {
    const used: Record<string, number> = {
      "first-token": 95,
      "second-token": 100,
      "third-token": 10,
    };
    const { ids, list } = setup((token) => used[token]);
    expect(await list()).toEqual([ids[2], ids[0], ids[1]]);
  });

  it("keeps today's order when usage cannot be read", async () => {
    const { ids, list } = setup(() => null);
    expect(await list()).toEqual(ids);
  });

  it("does not ask about usage when there is nothing to choose between", async () => {
    const { ids, list, asked, providers } = setup(() => 10);
    providers[ids[1]].enabled = false;
    providers[ids[2]].enabled = false;
    await list();
    expect(asked).toEqual([]);
  });

  it("does not ask for a rotation the person chose", async () => {
    const { list, asked, runtime } = setup(() => 10);
    runtime.pool.setStrategy("anthropic", "round_robin");
    await list();
    expect(asked).toEqual([]);
  });
});
