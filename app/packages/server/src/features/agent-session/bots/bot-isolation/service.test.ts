import { describe, expect, it } from "vitest";
import {
  createCloudBackend,
  createContainerBackend,
  createHostBackend,
  createBotPlacementService,
  sanitizeBotEnv,
  type CloudBotGatePorts,
  type BotPlacementService,
} from "./index.js";
import { createFakeRuntime } from "./fake-runtime.js";

function setup(
  options: {
    pref?: boolean | undefined;
    gates?: Partial<CloudBotGatePorts>;
    onHostFallback?: Parameters<typeof createBotPlacementService>[0]["onHostFallback"];
  } = {},
) {
  const state = { pref: options.pref, clock: 1000, docker: true, headroom: true };
  const cloudRuntime = createFakeRuntime("cloud");
  const containerRuntime = createFakeRuntime("ctr");
  const provisioned: string[] = [];
  const gates: CloudBotGatePorts = {
    hasCloudEntitlement: async () => true,
    isWebAccessOn: async () => true,
    hasCapacity: async () => true,
    isRevoked: async () => false,
    ...options.gates,
  };
  const service: BotPlacementService = createBotPlacementService({
    readIsolationPreference: async () => state.pref,
    isolatedBackends: [
      createCloudBackend(gates, cloudRuntime),
      createContainerBackend(
        { isRuntimeAvailable: async () => state.docker, hasHeadroom: async () => state.headroom },
        containerRuntime,
      ),
    ],
    hostBackend: createHostBackend({
      provision: async ({ botId }) => {
        provisioned.push(botId);
        return { workspaceId: `ws-${botId}` };
      },
    }),
    now: () => state.clock,
    onHostFallback: options.onHostFallback,
  });
  return { service, state, cloudRuntime, containerRuntime, provisioned };
}

describe("song bot placement", () => {
  it("prefers the Amble Cloud computer by default", async () => {
    const { service, provisioned } = setup();
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({
      ok: true,
      placement: { backend: "amble-cloud", isolated: true },
    });
    expect(provisioned).toEqual([]);
  });

  it.each([
    ["NO_ENTITLEMENT", { hasCloudEntitlement: async () => false }],
    ["WEB_ACCESS_OFF", { isWebAccessOn: async () => false }],
    ["NO_CAPACITY", { hasCapacity: async () => false }],
    ["REVOKED", { isRevoked: async () => true }],
  ] as const)("falls back past cloud with %s, then uses the container", async (reason, gates) => {
    const { service } = setup({ gates });
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({
      ok: true,
      placement: { backend: "local-container", fallbacks: [{ backend: "amble-cloud", reason }] },
    });
  });

  it("never provisions cloud compute for a Free user and lands on the host", async () => {
    const { service, state, cloudRuntime, provisioned } = setup({
      gates: { hasCloudEntitlement: async () => false },
    });
    state.docker = false;
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({
      ok: true,
      placement: {
        backend: "host",
        isolated: false,
        workspaceId: "ws-a",
        fallbacks: [
          { backend: "amble-cloud", reason: "NO_ENTITLEMENT" },
          { backend: "local-container", reason: "NO_RUNTIME" },
        ],
      },
    });
    expect(cloudRuntime.calls).toEqual([]);
    expect(provisioned).toEqual(["a"]);
  });

  it("reports NO_CAPACITY for a container host without headroom", async () => {
    const { service, state } = setup({ gates: { hasCloudEntitlement: async () => false } });
    state.headroom = false;
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({
      placement: { backend: "host", fallbacks: [{}, { reason: "NO_CAPACITY" }] },
    });
  });

  it("uses the host with SWITCH_OFF and touches no isolated backend", async () => {
    const { service, cloudRuntime, containerRuntime } = setup({ pref: false });
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({
      ok: true,
      placement: {
        backend: "host",
        fallbacks: [
          { backend: "amble-cloud", reason: "SWITCH_OFF" },
          { backend: "local-container", reason: "SWITCH_OFF" },
        ],
      },
    });
    expect([...cloudRuntime.calls, ...containerRuntime.calls]).toEqual([]);
  });

  it("falls back on a backend error or throw instead of blocking the bot", async () => {
    const { service, cloudRuntime } = setup();
    cloudRuntime.failNext("boom");
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({
      placement: {
        backend: "local-container",
        fallbacks: [{ backend: "amble-cloud", reason: "BACKEND_ERROR", detail: "boom" }],
      },
    });
    const throwing = setup({
      gates: {
        hasCloudEntitlement: async () => {
          throw new Error("offline");
        },
      },
    });
    const second = await throwing.service.ensure({ botId: "b" });
    expect(second).toMatchObject({ placement: { backend: "local-container" } });
  });

  it("treats an unreadable setting as the default (on)", async () => {
    const { service } = setup();
    const broken = createBotPlacementService({
      readIsolationPreference: async () => {
        throw new Error("unreadable");
      },
      isolatedBackends: [],
      hostBackend: createHostBackend({ provision: async () => ({ workspaceId: "w" }) }),
      now: () => 0,
    });
    expect(await broken.ensure({ botId: "a" })).toMatchObject({ ok: true });
    expect(service.list()).toEqual([]);
  });

  it("returns a typed failure only when the host itself cannot provision", async () => {
    const service = createBotPlacementService({
      readIsolationPreference: async () => true,
      isolatedBackends: [],
      hostBackend: createHostBackend({
        provision: async () => {
          throw new Error("disk full");
        },
      }),
      now: () => 0,
    });
    expect(await service.ensure({ botId: "a" })).toMatchObject({
      ok: false,
      code: "HOST_PROVISION_FAILED",
      detail: "disk full",
    });
  });

  it("never moves a running bot when the setting changes", async () => {
    const { service, state, cloudRuntime } = setup();
    await service.ensure({ botId: "a" });
    state.pref = false;
    const again = await service.ensure({ botId: "a" });
    expect(again).toMatchObject({ placement: { backend: "amble-cloud", reused: true } });
    expect(cloudRuntime.calls).toEqual(["ensure:a"]);
    await service.stop("a");
    expect(await service.ensure({ botId: "a" })).toMatchObject({ placement: { backend: "host" } });
  });

  it("re-places a host bot at its next start so a preference change can apply", async () => {
    const { service, state } = setup();
    state.pref = false;
    expect(await service.ensure({ botId: "h" })).toMatchObject({ placement: { backend: "host" } });
    state.pref = true;
    expect(await service.ensure({ botId: "h" })).toMatchObject({
      placement: { backend: "amble-cloud", reused: false },
    });
  });

  it("dedupes concurrent starts for one bot", async () => {
    const { service, cloudRuntime } = setup();
    await Promise.all([service.ensure({ botId: "a" }), service.ensure({ botId: "a" })]);
    expect(cloudRuntime.calls).toEqual(["ensure:a"]);
  });

  it("refuses to stop or reset a busy bot unless forced, and keeps the volume", async () => {
    const { service, cloudRuntime } = setup();
    await service.ensure({ botId: "a" });
    service.setBusy("a", true);
    expect(await service.stop("a")).toMatchObject({ ok: false, code: "BUSY" });
    expect(await service.reset("a")).toMatchObject({ ok: false, code: "BUSY" });
    expect(await service.reset("a", { force: true })).toMatchObject({ ok: true });
    await service.stop("a", { force: true });
    expect(cloudRuntime.volumes.has("a")).toBe(true);
    expect(await service.stop("a")).toMatchObject({ code: "NOT_PLACED" });
  });

  it("suspends only idle, isolated, non-busy bots", async () => {
    const { service, state } = setup({ gates: { hasCloudEntitlement: async () => false } });
    await service.ensure({ botId: "ctr-idle" });
    await service.ensure({ botId: "ctr-busy" });
    service.setBusy("ctr-busy", true);
    state.docker = false;
    await service.ensure({ botId: "host-bot" });
    state.clock += 10_000;
    expect(await service.suspendIdle(5_000)).toEqual(["ctr-idle"]);
    expect(
      service
        .list()
        .map((p) => p.botId)
        .sort(),
    ).toEqual(["ctr-busy", "host-bot"]);
  });

  it("revocation stops even a busy bot on that backend only", async () => {
    const { service } = setup();
    await service.ensure({ botId: "a" });
    service.setBusy("a", true);
    expect(await service.revoke("local-container")).toEqual([]);
    expect(await service.revoke("amble-cloud")).toEqual(["a"]);
    expect(service.list()).toEqual([]);
  });

  it("reconciles surviving isolated instances after a restart", async () => {
    const { service, cloudRuntime } = setup();
    await cloudRuntime.ensure({ botId: "z", egress: { mode: "deny-all" }, env: {} });
    expect(await service.reconcile()).toEqual(["z"]);
    expect(await service.reconcile()).toEqual([]);
  });

  it("defaults egress to deny-all and passes a sanitized env", async () => {
    const { service, cloudRuntime } = setup();
    await service.ensure({
      botId: "a",
      env: { PATH: "/bin", OPENAI_API_KEY: "secret", LANG: "en" },
    });
    const input = cloudRuntime.lastInput.get("a");
    expect(input?.egress).toEqual({ mode: "deny-all" });
    expect(input?.env).toEqual({ PATH: "/bin", LANG: "en" });
  });
});

describe("sanitizeBotEnv", () => {
  it("honours an explicit extra allow-list and drops undefined values", () => {
    expect(sanitizeBotEnv({ FOO: "1", BAR: undefined, TOKEN: "x" }, ["FOO", "BAR"])).toEqual({
      FOO: "1",
    });
  });
});

describe("song bot placement hardening", () => {
  it("does not reuse a running isolated bot once its entitlement has ended", async () => {
    const entitled = { value: true };
    const { service, state, cloudRuntime, provisioned } = setup({
      gates: { hasCloudEntitlement: async () => entitled.value },
    });
    state.docker = false;
    await service.ensure({ botId: "a" });
    entitled.value = false;
    const result = await service.ensure({ botId: "a" });
    expect(cloudRuntime.calls).toContain("stop:a");
    expect(result).toMatchObject({ ok: true, placement: { backend: "host", reused: false } });
    expect(provisioned).toEqual(["a"]);
  });

  it("keeps reusing a running bot when only Web Access or capacity gates change", async () => {
    const web = { value: true };
    const { service, cloudRuntime } = setup({ gates: { isWebAccessOn: async () => web.value } });
    await service.ensure({ botId: "a" });
    web.value = false;
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({ ok: true, placement: { backend: "amble-cloud", reused: true } });
    expect(cloudRuntime.calls).not.toContain("stop:a");
  });

  it("quarantines a bot whose stop failed on revoke and retries it on the sweep", async () => {
    const { service, cloudRuntime } = setup();
    await service.ensure({ botId: "a" });
    let failures = 1;
    const stop = cloudRuntime.stop.bind(cloudRuntime);
    cloudRuntime.stop = async (botId) => {
      if (failures-- > 0) throw new Error("fly down");
      await stop(botId);
    };
    expect(await service.revoke("amble-cloud")).toEqual([]);
    expect(service.quarantined()).toEqual(["a"]);
    expect(service.list()).toEqual([]);
    await service.suspendIdle(0);
    expect(service.quarantined()).toEqual([]);
    expect(cloudRuntime.calls.filter((call) => call === "stop:a")).toHaveLength(1);
  });

  it("reports a bot stopped only when the stop was confirmed", async () => {
    const { service } = setup();
    await service.ensure({ botId: "a" });
    expect(await service.revoke("amble-cloud")).toEqual(["a"]);
    expect(service.quarantined()).toEqual([]);
  });

  it("makes ensure wait for an idle suspend in progress instead of reusing a stopping bot", async () => {
    const { service, state, cloudRuntime } = setup();
    await service.ensure({ botId: "a" });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stop = cloudRuntime.stop.bind(cloudRuntime);
    cloudRuntime.stop = async (botId) => {
      await gate;
      await stop(botId);
    };
    state.clock += 10_000;
    const suspending = service.suspendIdle(1000);
    await Promise.resolve();
    const ensuring = service.ensure({ botId: "a" });
    release();
    expect(await suspending).toEqual(["a"]);
    const result = await ensuring;
    expect(result).toMatchObject({ ok: true, placement: { reused: false } });
    expect(cloudRuntime.calls.filter((call) => call === "ensure:a")).toHaveLength(2);
  });

  it("does not suspend a bot that is busy", async () => {
    const { service, state, cloudRuntime } = setup();
    await service.ensure({ botId: "a" });
    state.clock += 10_000;
    service.setBusy("a", true);
    state.clock += 10_000;
    expect(await service.suspendIdle(1000)).toEqual([]);
    expect(cloudRuntime.calls).not.toContain("stop:a");
  });

  it("does not move a bot with isolated files to the host after a transient error", async () => {
    const { service, state, cloudRuntime, provisioned } = setup();
    state.docker = false;
    await service.ensure({ botId: "a" });
    await service.stop("a");
    cloudRuntime.failNext("fly 503");
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({ ok: false, code: "ISOLATED_UNAVAILABLE", detail: "fly 503" });
    expect(provisioned).toEqual([]);
  });

  it("still lands a bot with no isolated files on the host after a transient error, and says so", async () => {
    const notices: unknown[] = [];
    const { service, cloudRuntime, containerRuntime } = setup({
      onHostFallback: (info) => notices.push(info),
    });
    cloudRuntime.failNext("fly 503");
    containerRuntime.failNext("docker down");
    const result = await service.ensure({ botId: "new" });
    expect(result).toMatchObject({ ok: true, placement: { backend: "host" } });
    expect(notices).toMatchObject([{ botId: "new", hadIsolatedData: false }]);
  });

  it("falls back to the host for a policy reason even when the bot has isolated files", async () => {
    const entitled = { value: true };
    const { service, state, provisioned } = setup({
      gates: { hasCloudEntitlement: async () => entitled.value },
    });
    state.docker = false;
    await service.ensure({ botId: "a" });
    await service.stop("a");
    entitled.value = false;
    const result = await service.ensure({ botId: "a" });
    expect(result).toMatchObject({ ok: true, placement: { backend: "host" } });
    expect(provisioned).toEqual(["a"]);
  });

  it("does not announce a host landing when the owner switched isolation off", async () => {
    const notices: unknown[] = [];
    const { service } = setup({ pref: false, onHostFallback: (info) => notices.push(info) });
    await service.ensure({ botId: "a" });
    expect(notices).toEqual([]);
  });
});
