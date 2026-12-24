import { describe, expect, it } from "vitest";
import { createFakeFlyApi } from "./fake-fly-api.js";
import { createFlyChordsRuntimeFromEnv, readFlyBotsConfig } from "./config.js";
import { appNameFor } from "./naming.js";
import { createFlyChordsRuntime } from "./runtime.js";
import type { FlyBotsConfig } from "./types.js";

const config: FlyBotsConfig = {
  organizationSlug: "amble-bots",
  region: "iad",
  image: `registry.fly.io/amble-bot-runtime@sha256:${"a".repeat(64)}`,
  tokenSecret: "s".repeat(40),
  maxMachines: 2,
};
const input = (botId: string, extra: Record<string, string> = {}) => ({
  botId,
  egress: { mode: "deny-all" } as const,
  env: { PATH: "/bin", ...extra },
});

function setup(overrides: { allowance?: boolean; profile?: "bot" | "bot-tasks" } = {}) {
  const api = createFakeFlyApi();
  const runtime = createFlyChordsRuntime({
    api,
    config,
    allowance: { hasAllowanceLeft: async () => overrides.allowance ?? true },
    selectProfile: () => overrides.profile ?? "bot",
  });
  return { api, runtime };
}

describe("Fly Chords runtime", () => {
  it("creates one private app, encrypted volume and machine named from a hash", async () => {
    const { api, runtime } = setup();
    const result = await runtime.ensure(input("Research Bot"));
    expect(result.ok).toBe(true);
    const app = [...api.apps.values()][0]!;
    expect(app.name).toBe(appNameFor("amble-bots", "Research Bot"));
    expect(app.name).not.toContain("Research");
    expect(app.network).toBe(app.name);
    expect(app.volumes[0]).toMatchObject({ name: "botdata", encrypted: true, size_gb: 1 });
    const machine = app.machines[0]!;
    expect(machine.name).not.toContain("Research");
    const machineConfig = machine.config as { services: unknown[]; guest: { memory_mb: number } };
    expect(machineConfig.services).toEqual([]);
    expect(machineConfig.guest.memory_mb).toBe(1024);
    expect(JSON.stringify(api.requests)).not.toContain("0.0.0.0");
  });

  it("gives bots that run main tasks the larger profile", async () => {
    const { api, runtime } = setup({ profile: "bot-tasks" });
    await runtime.ensure(input("a"));
    const app = [...api.apps.values()][0]!;
    expect((app.machines[0]!.config as { guest: { memory_mb: number } }).guest.memory_mb).toBe(
      4096,
    );
    expect(app.volumes[0]!.size_gb).toBe(3);
  });

  it("is idempotent and reuses a running machine", async () => {
    const { api, runtime } = setup();
    await runtime.ensure(input("a"));
    await runtime.ensure(input("a"));
    const app = [...api.apps.values()][0]!;
    expect(app.machines).toHaveLength(1);
    expect(app.volumes).toHaveLength(1);
  });

  it("passes only sanitized env plus a derived per-bot token and the egress policy", async () => {
    const { api, runtime } = setup();
    await runtime.ensure({
      botId: "a",
      egress: { mode: "allow-list", hosts: ["api.example.com"] },
      env: { PATH: "/bin" },
    });
    const env = ([...api.apps.values()][0]!.machines[0]!.config as { env: Record<string, string> })
      .env;
    expect(Object.keys(env).sort()).toEqual(["AMBLE_BOT_EGRESS", "AMBLE_BOT_TOKEN", "PATH"]);
    expect(JSON.parse(env.AMBLE_BOT_EGRESS!)).toEqual({
      mode: "allow-list",
      hosts: ["api.example.com"],
    });
    expect(env.AMBLE_BOT_TOKEN!.length).toBeGreaterThan(20);
    expect(env.AMBLE_BOT_TOKEN).not.toContain(config.tokenSecret);
  });

  it("stop keeps the volume and a later ensure restarts the same machine", async () => {
    const { api, runtime } = setup();
    await runtime.ensure(input("a"));
    await runtime.stop("a");
    const app = [...api.apps.values()][0]!;
    expect(app.machines[0]!.state).toBe("stopped");
    expect(await runtime.list()).toMatchObject([{ botId: "a", state: "stopped" }]);
    const again = await runtime.ensure(input("a"));
    expect(again.ok).toBe(true);
    expect(app.machines).toHaveLength(1);
    expect(app.machines[0]!.state).toBe("started");
  });

  it("recreates the machine on the same volume when env or egress changed while stopped", async () => {
    const { api, runtime } = setup();
    await runtime.ensure(input("a"));
    await runtime.stop("a");
    const app = [...api.apps.values()][0]!;
    const volumeId = app.volumes[0]!.id;
    await runtime.ensure(input("a", { TZ: "UTC" }));
    expect(app.volumes).toHaveLength(1);
    expect(app.volumes[0]!.id).toBe(volumeId);
    expect(app.machines).toHaveLength(1);
    expect((app.machines[0]!.config as { env: Record<string, string> }).env.TZ).toBe("UTC");
  });

  it("reset discards the machine but keeps the volume", async () => {
    const { api, runtime } = setup();
    await runtime.ensure(input("a"));
    const app = [...api.apps.values()][0]!;
    const before = app.machines[0]!.id;
    const volumeId = app.volumes[0]!.id;
    const result = await runtime.reset("a");
    expect(result.ok).toBe(true);
    expect(app.machines[0]!.id).not.toBe(before);
    expect(app.volumes[0]!.id).toBe(volumeId);
  });

  it("reports NO_RUNTIME when resetting a bot it never started", async () => {
    const { runtime } = setup();
    expect(await runtime.reset("ghost")).toMatchObject({ ok: false, reason: "NO_RUNTIME" });
  });

  it("returns NO_CAPACITY without calling create when the allowance is spent", async () => {
    const { api, runtime } = setup({ allowance: false });
    expect(await runtime.ensure(input("a"))).toMatchObject({ ok: false, reason: "NO_CAPACITY" });
    expect(api.requests.some((r) => r.method === "POST" && r.path.endsWith("/machines"))).toBe(
      false,
    );
  });

  it("enforces the machine cap across bots", async () => {
    const { runtime } = setup();
    expect((await runtime.ensure(input("a"))).ok).toBe(true);
    expect((await runtime.ensure(input("b"))).ok).toBe(true);
    expect(await runtime.ensure(input("c"))).toMatchObject({ ok: false, reason: "NO_CAPACITY" });
  });

  it("restarts its own stopped machine even when the cap is full", async () => {
    const { runtime } = setup();
    await runtime.ensure(input("a"));
    await runtime.ensure(input("b"));
    await runtime.stop("a");
    expect((await runtime.ensure(input("a"))).ok).toBe(true);
  });

  it("waits for Fly to finish stopping before reporting the stop done", async () => {
    const { api, runtime } = setup();
    await runtime.ensure(input("a"));
    await runtime.stop("a");
    const paths = api.requests.map((r) => r.path);
    const stopAt = paths.findIndex((p) => p.endsWith("/stop"));
    expect(paths.findIndex((p) => p.includes("wait?state=stopped"))).toBeGreaterThan(stopAt);
  });

  it("registers a daemon-hosting machine with its issued Cloud values on the larger profile", async () => {
    const api = createFakeFlyApi();
    const runtime = createFlyChordsRuntime({
      api,
      config,
      registration: {
        issue: async (botId) => ({
          computerId: `cc-${botId}`,
          runtimeUrl: "https://control.example.com",
          runtimeToken: "scoped-token",
        }),
      },
    });
    await runtime.ensure(input("a"));
    const machine = [...api.apps.values()][0]!.machines[0]!.config as {
      env: Record<string, string>;
      guest: { memory_mb: number };
    };
    expect(machine.env).toMatchObject({
      AMBLE_CLOUD_COMPUTER_ID: "cc-a",
      AMBLE_CLOUD_RUNTIME_URL: "https://control.example.com",
      AMBLE_CLOUD_RUNTIME_TOKEN: "scoped-token",
    });
    expect(machine.guest.memory_mb).toBe(4096);
  });

  it("starts without registration values when none can be issued", async () => {
    const api = createFakeFlyApi();
    const runtime = createFlyChordsRuntime({
      api,
      config,
      registration: { issue: async () => null },
    });
    await runtime.ensure(input("a"));
    const env = ([...api.apps.values()][0]!.machines[0]!.config as { env: Record<string, string> })
      .env;
    expect(Object.keys(env).some((key) => key.startsWith("AMBLE_CLOUD_"))).toBe(false);
  });

  it("maps Fly failures to BACKEND_ERROR without leaking the response body", async () => {
    const { api, runtime } = setup();
    api.failNext("/machines", 500);
    const result = await runtime.ensure(input("a"));
    expect(result).toMatchObject({ ok: false, reason: "BACKEND_ERROR" });
    expect(JSON.stringify(result)).not.toContain("secret-bearing");
  });

  it("stops a machine that never reports started", async () => {
    const { api, runtime } = setup();
    api.failNext("/wait", 408);
    const result = await runtime.ensure(input("a"));
    expect(result).toMatchObject({ ok: false, reason: "BACKEND_ERROR" });
    expect([...api.apps.values()][0]!.machines[0]!.state).toBe("stopped");
  });

  it("lists only machines it owns by the bot prefix", async () => {
    const { api, runtime } = setup();
    await runtime.ensure(input("a"));
    api.apps.set("someone-elses-app", {
      name: "someone-elses-app",
      org: "amble-bots",
      volumes: [],
      machines: [
        { id: "x", name: "other", state: "started", config: { metadata: { amble_bot_id: "z" } } },
      ],
    });
    expect((await runtime.list()).map((i) => i.botId)).toEqual(["a"]);
  });
});

describe("Fly bots configuration", () => {
  const env = {
    FLY_API_TOKEN: "tok",
    AMBLE_FLY_BOTS_ORG: "amble-bots",
    AMBLE_FLY_BOTS_IMAGE: config.image,
    AMBLE_FLY_BOTS_TOKEN_SECRET: "s".repeat(40),
  };

  it("reports NO_RUNTIME naming missing variables, never values", () => {
    const result = readFlyBotsConfig({ FLY_API_TOKEN: "super-secret" });
    expect(result).toMatchObject({ ok: false, reason: "NO_RUNTIME" });
    expect(JSON.stringify(result)).toContain("AMBLE_FLY_BOTS_ORG");
    expect(JSON.stringify(result)).not.toContain("super-secret");
  });

  it("defaults the region to iad and requires a digest-pinned image", () => {
    const ok = readFlyBotsConfig(env);
    expect(ok).toMatchObject({ ok: true, config: { region: "iad", maxMachines: 3 } });
    expect(
      readFlyBotsConfig({ ...env, AMBLE_FLY_BOTS_IMAGE: "registry.fly.io/app:latest" }),
    ).toMatchObject({ ok: false, reason: "NO_RUNTIME" });
  });

  it("builds a runtime from env and none when the token is missing", () => {
    const api = createFakeFlyApi();
    expect(createFlyChordsRuntimeFromEnv({ env, api }).ok).toBe(true);
    const { FLY_API_TOKEN: _omit, ...withoutToken } = env;
    expect(createFlyChordsRuntimeFromEnv({ env: withoutToken, api })).toMatchObject({
      ok: false,
      reason: "NO_RUNTIME",
    });
  });
});

describe("Fly Chords runtime hardening", () => {
  const envOf = (api: ReturnType<typeof createFakeFlyApi>, index = 0) =>
    ([...api.apps.values()][0]!.machines[index]!.config as { env: Record<string, string> }).env;

  it("rebuilds a reset from the machine itself after a host restart", async () => {
    const api = createFakeFlyApi();
    const make = () => createFlyChordsRuntime({ api, config, selectProfile: () => "bot" });
    await make().ensure({
      botId: "a",
      egress: { mode: "allow-list", hosts: ["example.com"] },
      env: { PATH: "/bin", TZ: "UTC" },
    });
    const restarted = make();
    const result = await restarted.reset("a");
    expect(result.ok).toBe(true);
    const env = envOf(api);
    expect(env.TZ).toBe("UTC");
    expect(JSON.parse(env.AMBLE_BOT_EGRESS!)).toEqual({
      mode: "allow-list",
      hosts: ["example.com"],
    });
  });

  it("falls back to deny-all when a machine's saved egress is unreadable", async () => {
    const api = createFakeFlyApi();
    const make = () => createFlyChordsRuntime({ api, config, selectProfile: () => "bot" });
    await make().ensure(input("a"));
    envOf(api).AMBLE_BOT_EGRESS = "not json";
    expect((await make().reset("a")).ok).toBe(true);
    expect(JSON.parse(envOf(api).AMBLE_BOT_EGRESS!)).toEqual({ mode: "deny-all" });
  });

  it("gives a replaced machine a new token", async () => {
    const { api, runtime } = setup();
    await runtime.ensure(input("a"));
    const before = envOf(api).AMBLE_BOT_TOKEN;
    await runtime.reset("a");
    expect(envOf(api).AMBLE_BOT_TOKEN).not.toBe(before);
  });

  it("never destroys a running machine to apply a changed setting", async () => {
    const { api, runtime } = setup();
    await runtime.ensure(input("a"));
    const app = [...api.apps.values()][0]!;
    const id = app.machines[0]!.id;
    const result = await runtime.ensure(input("a", { TZ: "UTC" }));
    expect(result.ok).toBe(true);
    expect(app.machines.map((machine) => machine.id)).toEqual([id]);
    expect(envOf(api).TZ).toBeUndefined();
  });

  it("does not replace a stopped machine just because a registration token rotated", async () => {
    const api = createFakeFlyApi();
    let counter = 0;
    const runtime = createFlyChordsRuntime({
      api,
      config,
      selectProfile: () => "bot",
      registration: {
        issue: async () => ({
          computerId: "c1",
          runtimeUrl: "https://cloud.example/run",
          runtimeToken: `token-${counter++}`,
        }),
      },
    });
    await runtime.ensure(input("a"));
    const app = [...api.apps.values()][0]!;
    const id = app.machines[0]!.id;
    await runtime.stop("a");
    await runtime.ensure(input("a"));
    expect(app.machines.map((machine) => machine.id)).toEqual([id]);
  });

  it("does not let bots starting together exceed the machine cap", async () => {
    const { api, runtime } = setup();
    const results = await Promise.all(["a", "b", "c", "d"].map((id) => runtime.ensure(input(id))));
    expect(results.filter((result) => result.ok)).toHaveLength(2);
    const machines = [...api.apps.values()].reduce((sum, app) => sum + app.machines.length, 0);
    expect(machines).toBe(2);
  });
});
