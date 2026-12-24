import { describe, expect, it } from "vitest";
import type { CloudBotGatePorts } from "../bot-isolation/index.js";
import { createFakeFlyApi } from "./fake-fly-api.js";
import { createFlyBotDesktopSession } from "./desktop-runtime.js";
import { desktopAccessToken, verifyTakeoverToken } from "./desktop-token.js";
import { readFlyDesktopConfig } from "./desktop-config.js";
import type { FlyBotsConfig } from "./types.js";

const config: FlyBotsConfig = {
  organizationSlug: "amble-bots",
  region: "iad",
  image: `registry.fly.io/amble-desktop@sha256:${"b".repeat(64)}`,
  tokenSecret: "s".repeat(40),
  maxMachines: 1,
};
function openGates(
  over: Partial<Record<keyof CloudBotGatePorts, boolean>> = {},
): CloudBotGatePorts {
  return {
    hasCloudEntitlement: async () => over.hasCloudEntitlement ?? true,
    isWebAccessOn: async () => over.isWebAccessOn ?? true,
    hasCapacity: async () => over.hasCapacity ?? true,
    isRevoked: async () => over.isRevoked ?? false,
  };
}
const PNG = Buffer.from("png-bytes");

function setup(gates = openGates(), healthy = true) {
  const api = createFakeFlyApi();
  const fetched: Array<{ url: string; auth: string | null }> = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get("authorization");
    fetched.push({ url: String(url), auth });
    if (!healthy) throw new Error("connection refused");
    if (String(url).endsWith("/healthz")) return new Response("ok", { status: 200 });
    return new Response(PNG, { status: 200, headers: { "content-type": "image/png" } });
  }) as unknown as typeof fetch;
  const desktop = createFlyBotDesktopSession({ api, config, gates, fetcher, now: () => 1_000 });
  return { api, desktop, fetched };
}

describe("Fly bot desktop session", () => {
  it("creates a separate public app with a service, deny-all egress and no volume", async () => {
    const { api, desktop } = setup();
    expect(await desktop.ensure("bot-a")).toEqual({ ok: true, status: { state: "starting" } });
    const app = [...api.apps.values()][0]!;
    expect(app.name.startsWith("amble-desk-")).toBe(true);
    expect(app.name).not.toContain("bot-a");
    expect(api.requests.some((r) => r.path.endsWith("/ip_assignments"))).toBe(true);
    // Shapes pinned to the official Machines OpenAPI (docs.fly.io/api/machines/openapi.json).
    const create = api.requests.find((r) => r.method === "POST" && r.path === "/v1/apps");
    expect(Object.keys(create!.body as object).sort()).toEqual(["name", "network", "org_slug"]);
    expect(
      api.requests
        .filter((r) => r.path.endsWith("/ip_assignments"))
        .map((r) => (r.body as { type: string }).type),
    ).toEqual(["shared_v4", "v6"]);
    const cfg = app.machines[0]!.config as Record<string, unknown>;
    expect(JSON.stringify(cfg.services)).toContain("8080");
    // Live Fly woke a stopped desktop on any request unless these are set.
    const service = (cfg.services as Array<Record<string, unknown>>)[0]!;
    expect(service.autostart).toBe(false);
    expect(service.autostop).toBe("off");
    expect(cfg.mounts).toBeUndefined();
    const env = cfg.env as Record<string, string>;
    expect(JSON.parse(env.AMBLE_BOT_EGRESS!)).toEqual({ mode: "deny-all" });
    expect(env.AMBLE_DESKTOP_TOKEN).toBe(
      desktopAccessToken(config.tokenSecret, "amble-bots", "bot-a"),
    );
    expect(app.volumes).toHaveLength(0);
  });

  it("reports running only when the agent answers its health check", async () => {
    const up = setup();
    await up.desktop.ensure("bot-a");
    expect(await up.desktop.status("bot-a")).toMatchObject({ state: "running" });
    const down = setup(openGates(), false);
    await down.desktop.ensure("bot-a");
    expect(await down.desktop.status("bot-a")).toEqual({ state: "starting" });
    expect(await down.desktop.open("bot-a")).toEqual({ ok: false, reason: "NOT_RUNNING" });
  });

  it("mints a short-lived bot-scoped takeover token without exposing the access token", async () => {
    const { desktop } = setup();
    await desktop.ensure("bot-a");
    const opened = await desktop.open("bot-a");
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.expiresAtMs).toBe(1_000 + 5 * 60_000);
    const url = new URL(opened.url);
    expect(url.protocol).toBe("https:");
    const t = url.searchParams.get("t")!;
    const access = desktopAccessToken(config.tokenSecret, "amble-bots", "bot-a");
    expect(opened.url).not.toContain(access);
    expect(verifyTakeoverToken(access, "bot-a", t, 2_000)).toBe(true);
    expect(verifyTakeoverToken(access, "bot-b", t, 2_000)).toBe(false);
    expect(verifyTakeoverToken(access, "bot-a", t, opened.expiresAtMs + 1)).toBe(false);
  });

  it("fetches preview frames with the bearer token for that bot only", async () => {
    const { desktop, fetched } = setup();
    await desktop.ensure("bot-a");
    const frame = await desktop.preview("bot-a");
    expect(frame).toEqual({ dataBase64: PNG.toString("base64"), mimeType: "image/png" });
    const shot = fetched.find((f) => f.url.endsWith("/v1/screenshot"))!;
    expect(shot.auth).toBe(
      `Bearer ${desktopAccessToken(config.tokenSecret, "amble-bots", "bot-a")}`,
    );
  });

  it.each([
    ["NO_ENTITLEMENT", { hasCloudEntitlement: false }],
    ["WEB_ACCESS_OFF", { isWebAccessOn: false }],
    ["NO_CAPACITY", { hasCapacity: false }],
  ] as const)("refuses with %s and provisions nothing", async (reason, gates) => {
    const { api, desktop } = setup(openGates(gates));
    expect(await desktop.ensure("bot-a")).toEqual({ ok: false, reason });
    expect(api.apps.size).toBe(0);
    expect(await desktop.open("bot-a")).toEqual({ ok: false, reason });
    expect(await desktop.preview("bot-a")).toBeNull();
  });

  it("stops a running desktop once access is revoked", async () => {
    let revoked = false;
    const api = createFakeFlyApi();
    const gates: CloudBotGatePorts = { ...openGates(), isRevoked: async () => revoked };
    const desktop = createFlyBotDesktopSession({
      api,
      config,
      gates,
      fetcher: (async () => new Response("ok")) as unknown as typeof fetch,
    });
    await desktop.ensure("bot-a");
    revoked = true;
    expect(await desktop.status("bot-a")).toEqual({ state: "unavailable", reason: "REVOKED" });
    expect([...api.apps.values()][0]!.machines[0]!.state).toBe("stopped");
  });

  it("enforces the machine cap and hides provider bodies on failure", async () => {
    const { api, desktop } = setup();
    await desktop.ensure("bot-a");
    expect(await desktop.ensure("bot-b")).toEqual({ ok: false, reason: "NO_CAPACITY" });
    api.failNext("/machines", 500);
    const failed = await desktop.ensure("bot-a");
    expect(failed.ok).toBe(false);
    expect(JSON.stringify(failed)).not.toContain("secret-bearing");
  });

  it("stop stops the machine and open is then unavailable", async () => {
    const { api, desktop } = setup();
    await desktop.ensure("bot-a");
    await desktop.stop("bot-a");
    expect([...api.apps.values()][0]!.machines[0]!.state).toBe("stopped");
    expect(await desktop.open("bot-a")).toEqual({ ok: false, reason: "NOT_RUNNING" });
  });
});

describe("Fly bot desktop session: sweep", () => {
  function sweepSetup() {
    const api = createFakeFlyApi();
    const clock = { t: 1_000 };
    const gate = { entitled: true, webAccess: true };
    const gates: CloudBotGatePorts = {
      hasCloudEntitlement: async () => gate.entitled,
      isWebAccessOn: async () => gate.webAccess,
      hasCapacity: async () => true,
      isRevoked: async () => false,
    };
    const fetcher = (async () => new Response("ok", { status: 200 })) as unknown as typeof fetch;
    const desktop = createFlyBotDesktopSession({
      api,
      config,
      gates,
      fetcher,
      now: () => clock.t,
      idleMs: 10 * 60_000,
    });
    const states = () => [...api.apps.values()].flatMap((a) => a.machines.map((m) => m.state));
    return { api, desktop, clock, gate, states };
  }

  it("stops a desktop that sat idle and leaves a recently used one running", async () => {
    const { desktop, clock, states } = sweepSetup();
    await desktop.ensure("bot-a");
    clock.t += 5 * 60_000;
    expect(await desktop.sweep!()).toEqual({ stopped: 0 });
    expect(states()).toEqual(["started"]);
    await desktop.open("bot-a"); // person is using it
    clock.t += 9 * 60_000;
    expect(await desktop.sweep!()).toEqual({ stopped: 0 });
    clock.t += 2 * 60_000;
    expect(await desktop.sweep!()).toEqual({ stopped: 1 });
    expect(states()).toEqual(["stopped"]);
  });

  it("stops a running desktop when the Cloud entitlement ends", async () => {
    const { desktop, gate, states } = sweepSetup();
    await desktop.ensure("bot-a");
    gate.entitled = false;
    expect(await desktop.sweep!()).toEqual({ stopped: 1 });
    expect(states()).toEqual(["stopped"]);
  });

  it("does not stop a desktop because Web Access was turned off", async () => {
    const { desktop, gate, states } = sweepSetup();
    await desktop.ensure("bot-a");
    gate.webAccess = false;
    expect(await desktop.sweep!()).toEqual({ stopped: 0 });
    expect(states()).toEqual(["started"]);
  });

  it("adopts a desktop it has not seen as freshly used instead of stopping it", async () => {
    const { api, desktop, clock, states } = sweepSetup();
    await desktop.ensure("bot-a");
    // A host restart loses the in-memory record; the first sweep must not stop a live desktop.
    const restarted = createFlyBotDesktopSession({
      api,
      config,
      gates: openGates(),
      now: () => clock.t,
      idleMs: 10 * 60_000,
    });
    clock.t += 60 * 60_000;
    expect(await restarted.sweep!()).toEqual({ stopped: 0 });
    expect(states()).toEqual(["started"]);
    clock.t += 11 * 60_000;
    expect(await restarted.sweep!()).toEqual({ stopped: 1 });
  });
});

describe("Fly bot desktop session: missing-app handling", () => {
  function withAppRead(read: (n: number) => { status: number; body: unknown } | null) {
    const api = createFakeFlyApi();
    const inner = api.request.bind(api);
    let reads = 0;
    api.request = async (req) => {
      if (req.method === "GET" && /^\/v1\/apps\/amble-desk-[a-z0-9]+$/u.test(req.path)) {
        const forced = read(++reads);
        if (forced) {
          api.requests.push(req);
          return forced;
        }
      }
      return inner(req);
    };
    const gates = openGates();
    const fetcher = (async () => new Response("ok")) as unknown as typeof fetch;
    return {
      api,
      desktop: createFlyBotDesktopSession({ api, config, gates, fetcher, now: () => 1 }),
    };
  }

  it("creates the app when Fly answers 401 with an app-not-found body", async () => {
    const { api, desktop } = withAppRead(() => ({ status: 401, body: { error: "App not found" } }));
    expect((await desktop.ensure("bot-a")).ok).toBe(true);
    expect(api.requests.some((r) => r.method === "POST" && r.path === "/v1/apps")).toBe(true);
  });

  it("does not create an app when the token is rejected for another reason", async () => {
    const { api, desktop } = withAppRead(() => ({ status: 401, body: { error: "bad token" } }));
    expect((await desktop.ensure("bot-a")).ok).toBe(false);
    expect(api.requests.some((r) => r.method === "POST" && r.path === "/v1/apps")).toBe(false);
  });

  it("continues when creation loses a race and the app is then readable", async () => {
    const { api, desktop } = withAppRead((n) =>
      n === 1 ? { status: 404, body: undefined } : { status: 200, body: {} },
    );
    const inner = api.request.bind(api);
    api.request = async (req) => {
      if (req.method !== "POST" || req.path !== "/v1/apps") return inner(req);
      await inner(req); // the other start created it first
      return { status: 422, body: { error: "taken" } };
    };
    expect((await desktop.ensure("bot-a")).ok).toBe(true);
  });
});

describe("desktop config", () => {
  const env = {
    FLY_API_TOKEN: "tok",
    AMBLE_FLY_BOTS_ORG: "amble-bots",
    AMBLE_FLY_BOTS_TOKEN_SECRET: "s".repeat(40),
  };
  it("needs a digest-pinned desktop image", () => {
    expect(readFlyDesktopConfig(env)).toMatchObject({ ok: false, reason: "NO_RUNTIME" });
    expect(readFlyDesktopConfig({ ...env, AMBLE_FLY_BOT_DESKTOP_IMAGE: "latest" }).ok).toBe(false);
    expect(readFlyDesktopConfig({ ...env, AMBLE_FLY_BOT_DESKTOP_IMAGE: config.image }).ok).toBe(
      true,
    );
  });
});
