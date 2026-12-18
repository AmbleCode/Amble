import { afterEach, expect, test, vi } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { ProviderInstaller } from "./installer.js";
import { HostProviderInstallation } from "./service.js";
import { PROVIDER_INSTALL_RECIPES } from "./recipes.js";
import {
  AUTOMATIC_UPDATE_INTERVAL_MS,
  AUTOMATIC_UPDATE_PINS,
  hasLiveSessionsForProvider,
  type SystemUpdatePath,
} from "./automatic-updates.js";
import { createPaseoSystemUpdates, type PaseoInstallations } from "./paseo-system-updates.js";
import type { ProviderInstallationHost } from "./types.js";
import type { ProviderInstallRecipe } from "./recipes.js";
import type { AutomaticUpdateStateStore } from "./automatic-update-state.js";

const services: HostProviderInstallation[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.close()));
  vi.useRealTimers();
});

function setup(
  enabled = false,
  extraOptions?: {
    stateStore?: AutomaticUpdateStateStore;
    hasRunningSessionsForProvider?: (provider: string) => boolean;
    clock?: () => number;
    systemUpdates?: SystemUpdatePath;
  },
) {
  vi.useFakeTimers();
  let current = MutableDaemonConfigSchema.parse({
    mcp: { injectIntoAgents: false },
    autoUpdateProviderClis: enabled,
    providers: { omp: { enabled: false } },
  });
  const listeners = new Set<() => void>();
  const config = {
    get: () => current,
    onChange: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const versions: Record<
    string,
    {
      installedVersion: string | null;
      source: "system" | "managed" | "custom" | "missing";
      installedRevision?: number | null;
    }
  > = {
    codex: { installedVersion: "0.1.0", source: "system" },
    claude: { installedVersion: "0.1.0", source: "managed" },
    opencode: { installedVersion: "0.1.0", source: "custom" },
    copilot: { installedVersion: null, source: "missing" },
    pi: { installedVersion: "999.0.0", source: "system" },
    omp: { installedVersion: "0.1.0", source: "managed" },
  };
  const host: ProviderInstallationHost = {
    check: vi.fn(async () => true),
    inspect: vi.fn(async (provider) => versions[provider]),
    configuration: vi.fn(async () => "null"),
    activate: vi.fn(async (provider) => {
      const recipe = PROVIDER_INSTALL_RECIPES.find((r) => r.id === provider)!;
      versions[provider] = {
        installedVersion: recipe.version,
        source: "managed",
        ...("installationRevision" in recipe
          ? { installedRevision: recipe.installationRevision }
          : {}),
      };
    }),
    close: vi.fn(async () => {}),
  };
  const prepared = {
    command: ["/managed/provider"],
    runtimePath: "/managed",
    discard: vi.fn(async () => {}),
  };
  const prepare = vi.fn(async (_destination: string, _recipe: ProviderInstallRecipe) => prepared);
  const installer = new ProviderInstaller({
    destination: "/owned/tools",
    connect: async () => host,
    prepare,
  });
  const service = new HostProviderInstallation({
    paseoHome: "/owned",
    serverId: "host",
    daemonConfigStore: config as DaemonConfigStore,
    installer,
    inspectHost: () => host,
  });
  const onInstalled = vi.fn(async () => {});
  const onError = vi.fn();
  const onStatus = vi.fn();
  service.startAutomaticUpdates({
    config,
    onInstalled,
    onError,
    reportStatus: onStatus,
    stateStore: extraOptions?.stateStore ?? {
      read: async () => null,
      recordCheck: async () => {},
    },
    hasRunningSessionsForProvider: extraOptions?.hasRunningSessionsForProvider,
    clock: extraOptions?.clock,
    systemUpdates: extraOptions?.systemUpdates,
  });
  services.push(service);
  return {
    service,
    installer,
    host,
    prepared,
    prepare,
    onInstalled,
    onError,
    onStatus,
    listeners,
    versions,
    setOmpEnabled: (value: boolean) => {
      current = { ...current, providers: { ...current.providers, omp: { enabled: value } } };
    },
    setEnabled: (value: boolean) => {
      current = { ...current, autoUpdateProviderClis: value };
      for (const listener of listeners) listener();
    },
  };
}

test("off performs no probes or installs; enabling updates installed eligible CLIs without a client", async () => {
  const f = setup();
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS);
  expect(f.host.inspect).not.toHaveBeenCalled();
  f.setEnabled(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.onInstalled.mock.calls).toEqual([["codex"], ["claude"]]);
  expect(f.prepare).toHaveBeenCalledTimes(2);
  expect(f.service.status("owner").job).toMatchObject({ providerId: "claude", phase: "installed" });
  expect(f.onError).not.toHaveBeenCalled();
  expect(f.onStatus).toHaveBeenCalledWith(
    expect.objectContaining({
      result: "updated",
      updated: ["codex", "claude"],
    }),
  );
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS);
  expect(f.prepare).toHaveBeenCalledTimes(2);
});

test("saved update consent keeps OpenCode v1 on its fixed legacy recipe", async () => {
  const f = setup(true);
  for (const recipe of PROVIDER_INSTALL_RECIPES)
    f.versions[recipe.id] = {
      installedVersion: recipe.version,
      source: "managed",
      installedRevision: 2,
    };
  f.versions.opencode = { installedVersion: "1.18.29", source: "managed" };
  vi.mocked(f.host.activate).mockImplementation(async (provider) => {
    f.versions[provider] = { installedVersion: "1.18.30", source: "managed" };
  });
  await vi.advanceTimersByTimeAsync(1);
  expect(f.prepare).toHaveBeenCalledOnce();
  expect(f.prepare.mock.calls[0]?.[1]).toMatchObject({
    id: "opencode",
    package: "opencode-ai",
    version: "1.18.30",
  });
  expect(f.onInstalled.mock.calls).toEqual([["opencode"]]);
  expect(f.onError).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS);
  expect(f.prepare).toHaveBeenCalledOnce();
});

test("saved true starts automatically and an unrelated session revocation does not revoke host consent", async () => {
  const f = setup(true);
  f.service.revoke("disconnected-owner");
  await vi.advanceTimersByTimeAsync(1);
  expect(f.prepare).toHaveBeenCalledTimes(2);
  f.setEnabled(false);
  const inspections = vi.mocked(f.host.inspect!).mock.calls.length;
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS * 2);
  expect(f.host.inspect).toHaveBeenCalledTimes(inspections);
});

test.each(["disable", "close"])(
  "%s invalidates an in-flight inspection before any download",
  async (action) => {
    const f = setup(true);
    let release!: (value: { installedVersion: string; source: "system" }) => void;
    const pending = new Promise<{ installedVersion: string; source: "system" }>((resolve) => {
      release = resolve;
    });
    vi.mocked(f.host.inspect!).mockImplementation(async () => pending);
    await vi.advanceTimersByTimeAsync(1);
    const closing = action === "close" ? f.service.close() : undefined;
    if (action === "disable") f.setEnabled(false);
    release({ installedVersion: "0.1.0", source: "system" });
    await vi.advanceTimersByTimeAsync(1);
    await closing;
    expect(f.prepare).not.toHaveBeenCalled();
  },
);

test("turning off during preparation discards the download and never activates it", async () => {
  const f = setup(true);
  let release!: (value: typeof f.prepared) => void;
  f.prepare.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await vi.advanceTimersByTimeAsync(1);
  expect(f.service.status("owner").job?.phase).toBe("installing");
  f.setEnabled(false);
  release(f.prepared);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.prepared.discard).toHaveBeenCalledOnce();
  expect(f.host.activate).not.toHaveBeenCalled();
  expect(f.service.status("owner").job?.phase).toBe("cancelled");
});

test("manual installation keeps its queue slot and automatic updates resume after it finishes", async () => {
  const f = setup();
  let release!: (value: typeof f.prepared) => void;
  f.prepare.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await f.service.start("owner", "codex", true);
  await vi.advanceTimersByTimeAsync(1);
  f.setEnabled(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.prepare).toHaveBeenCalledOnce();
  release(f.prepared);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(f.onInstalled.mock.calls).toEqual([["claude"]]);
  expect(f.prepare).toHaveBeenCalledTimes(2);
});

test("disabling during activation finishes verification without starting another CLI update", async () => {
  const f = setup(true);
  const activate = vi.mocked(f.host.activate).getMockImplementation()!;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.mocked(f.host.activate).mockImplementationOnce(async (...args) => {
    await pending;
    await activate(...args);
  });
  await vi.advanceTimersByTimeAsync(1);
  expect(f.service.status("owner").job?.phase).toBe("activating");
  f.setEnabled(false);
  release();
  await vi.advanceTimersByTimeAsync(1);
  expect(f.service.status("owner").job?.phase).toBe("installed");
  expect(f.onInstalled.mock.calls).toEqual([["codex"]]);
  expect(f.prepared.discard).not.toHaveBeenCalled();
  expect(f.prepare).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("failed downloads report a fixed code and retry on the check without a tight loop", async () => {
  const f = setup(true);
  f.prepare.mockRejectedValue(new Error("secret installer output"));
  await vi.advanceTimersByTimeAsync(1);
  expect(f.service.status("owner").job).toMatchObject({
    phase: "error",
    code: "PROVIDER_INSTALL_FAILED",
  });
  expect(f.onError).toHaveBeenCalledWith("PROVIDER_INSTALL_FAILED");
  expect(f.onStatus).toHaveBeenCalledWith(
    expect.objectContaining({
      result: "failed",
      failures: [
        { provider: "codex", message: "PROVIDER_INSTALL_FAILED" },
        { provider: "claude", message: "PROVIDER_INSTALL_FAILED" },
      ],
    }),
  );
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS - 2);
  expect(f.prepare).toHaveBeenCalledTimes(2);
  f.prepare.mockResolvedValue(f.prepared);
  await vi.advanceTimersByTimeAsync(2);
  expect(f.onInstalled.mock.calls).toEqual([["codex"], ["claude"]]);
});

test("saved consent refreshes an enabled stale same-version managed OMP exactly once", async () => {
  const f = setup(true);
  for (const recipe of PROVIDER_INSTALL_RECIPES) {
    f.versions[recipe.id] = {
      installedVersion: recipe.version,
      source: "managed",
      installedRevision: 2,
    };
  }
  f.versions.omp.installedRevision = null;
  f.setOmpEnabled(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.prepare).toHaveBeenCalledOnce();
  expect(f.onInstalled.mock.calls).toEqual([["omp"]]);
  expect(f.service.status("owner").job).toMatchObject({ providerId: "omp", phase: "installed" });
  expect(
    (await f.service.status("owner", true)).recipes.find(({ id }) => id === "omp")?.updateAvailable,
  ).toBe(false);
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS);
  expect(f.prepare).toHaveBeenCalledOnce();
  expect(f.onError).not.toHaveBeenCalled();
});

test.each([
  { source: "managed", installedVersion: "18.1.19", installedRevision: null, enabled: false },
  { source: "managed", installedVersion: "18.1.19", installedRevision: 2, enabled: true },
  { source: "managed", installedVersion: "18.1.19", installedRevision: 3, enabled: true },
  { source: "managed", installedVersion: "18.1.20", installedRevision: null, enabled: true },
  { source: "system", installedVersion: "18.1.19", installedRevision: null, enabled: true },
  { source: "custom", installedVersion: "18.1.19", installedRevision: null, enabled: true },
] as const)("saved consent skips ineligible same-version refreshes: %j", async (input) => {
  const f = setup(true);
  for (const recipe of PROVIDER_INSTALL_RECIPES) {
    f.versions[recipe.id] = {
      installedVersion: recipe.version,
      source: "managed",
      installedRevision: 2,
    };
  }
  f.versions.omp = input;
  f.setOmpEnabled(input.enabled);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.prepare).not.toHaveBeenCalled();
  expect(f.host.activate).not.toHaveBeenCalled();
  expect(f.onInstalled).not.toHaveBeenCalled();
});

test("skips providers with active running sessions", async () => {
  const f = setup(true, {
    hasRunningSessionsForProvider: (p) => p === "codex",
  });
  await vi.advanceTimersByTimeAsync(1);
  // codex is skipped because it has running sessions, claude runs
  expect(f.onInstalled.mock.calls).toEqual([["claude"]]);
  expect(f.prepare).toHaveBeenCalledTimes(1);
});

test("resumes remaining interval or overdue check from state store after restart", async () => {
  let currentTime = 10_000_000;
  let lastSaved: string | null = null;
  const mockStateStore: AutomaticUpdateStateStore = {
    read: async () =>
      lastSaved ? { lastCheckedAt: lastSaved, pins: AUTOMATIC_UPDATE_PINS } : null,
    recordCheck: async (ts) => {
      lastSaved = ts;
    },
  };

  // 1 hour ago check occurred
  lastSaved = new Date(currentTime - 1 * 60 * 60 * 1000).toISOString();
  const f = setup(true, {
    stateStore: mockStateStore,
    clock: () => currentTime,
  });

  // At 1ms, it shouldn't run because 4 hours remain
  await vi.advanceTimersByTimeAsync(1);
  expect(f.prepare).not.toHaveBeenCalled();

  // Advance by remaining 4 hours (4 * 60 * 60 * 1000)
  currentTime += 4 * 60 * 60 * 1000;
  await vi.advanceTimersByTimeAsync(4 * 60 * 60 * 1000);
  expect(f.prepare).toHaveBeenCalledTimes(2);
});

function fakePaseo(availableFor: string[]) {
  return {
    available: vi.fn(
      async (provider: string): Promise<"available" | "none" | { blocked: string }> =>
        availableFor.includes(provider) ? "available" : "none",
    ),
    update: vi.fn(async (_provider: string) => ({ status: "succeeded" as const })),
    busy: vi.fn(() => false),
  };
}

test("a user-installed CLI updates through the core path the manual Update button uses", async () => {
  const paseo = fakePaseo(["codex"]);
  const f = setup(true, { systemUpdates: paseo });
  await vi.advanceTimersByTimeAsync(1);
  expect(paseo.update.mock.calls).toEqual([["codex"]]);
  // Only the managed Claude install takes the pinned, verified recipe.
  expect(f.prepare.mock.calls.map((call) => call[1].id)).toEqual(["claude"]);
  expect(f.onInstalled.mock.calls).toEqual([["codex"], ["claude"]]);
  expect(f.host.activate).not.toHaveBeenCalledWith(
    "codex",
    expect.anything(),
    expect.anything(),
    expect.anything(),
  );
  // Custom OpenCode and missing Copilot are never asked.
  expect(paseo.available.mock.calls.map((call) => call[0]).sort()).toEqual(["codex", "pi"]);
});

test("a user-installed CLI newer than the pin is never downgraded or replaced", async () => {
  const paseo = fakePaseo([]);
  const f = setup(true, { systemUpdates: paseo });
  f.versions.codex = { installedVersion: "999.0.0", source: "system" };
  f.versions.opencode = { installedVersion: "2.4.1", source: "system" };
  await vi.advanceTimersByTimeAsync(1);
  expect(paseo.update).not.toHaveBeenCalled();
  expect(f.prepare.mock.calls.map((call) => call[1].id)).toEqual(["claude"]);
  expect(f.onStatus).toHaveBeenCalledWith(
    expect.objectContaining({ result: "updated", updated: ["claude"] }),
  );
});

test("a user-installed OpenCode v1 never jumps to v2, even when its updater reports one", async () => {
  const paseo = fakePaseo(["codex", "opencode", "pi"]);
  const f = setup(true, { systemUpdates: paseo });
  f.versions.opencode = { installedVersion: "1.18.29", source: "system" };
  await vi.advanceTimersByTimeAsync(1);
  expect(paseo.update.mock.calls.map((call) => call[0])).not.toContain("opencode");
  expect(paseo.available.mock.calls.map((call) => call[0])).not.toContain("opencode");
  const opencode = f.prepare.mock.calls.find((call) => call[1].id === "opencode")?.[1];
  expect(opencode).toMatchObject({ package: "opencode-ai", version: "1.18.30" });
});

test("turning off during a core update lets it settle and starts no further update", async () => {
  let finish!: () => void;
  const paseo = fakePaseo(["codex", "pi"]);
  paseo.update.mockImplementationOnce(
    () => new Promise((resolve) => (finish = () => resolve({ status: "succeeded" }))),
  );
  const f = setup(true, { systemUpdates: paseo });
  await vi.advanceTimersByTimeAsync(1);
  expect(paseo.update.mock.calls).toEqual([["codex"]]);
  f.setEnabled(false);
  finish();
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS * 2);
  expect(paseo.update.mock.calls).toEqual([["codex"]]);
  expect(f.prepare).not.toHaveBeenCalled();
});

test("a failed core update is reported with the provider and retried only at the next check", async () => {
  const paseo = fakePaseo(["codex"]);
  paseo.update.mockResolvedValue({ status: "failed", message: "npm exited 1" } as never);
  const f = setup(true, { systemUpdates: paseo });
  await vi.advanceTimersByTimeAsync(1);
  expect(f.onStatus).toHaveBeenCalledWith(
    expect.objectContaining({
      result: "failed",
      failures: [{ provider: "codex", message: "npm exited 1" }],
    }),
  );
  expect(paseo.update).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS - 10);
  expect(paseo.update).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(20);
  expect(paseo.update).toHaveBeenCalledTimes(2);
});

test("the core adapter updates only when the provider can update and reports one available", async () => {
  type Listener = Parameters<PaseoInstallations["observeUpdates"]>[1];
  let listener: Listener | undefined;
  const installations = {
    inspect: vi.fn(async (provider: string) => (provider === "codex" ? { canUpdate: true } : {})),
    checkForUpdates: vi.fn(async () => ({ status: "available" as const })),
    getUpdate: vi.fn(() => null),
    observeUpdates: vi.fn((_provider: string, next: Listener) => {
      listener = next;
      return () => {
        listener = undefined;
      };
    }),
    update: vi.fn(() => ({
      provider: "codex",
      operation: { status: "running" as const, id: "op-1", startedAt: "t" },
    })),
  } as unknown as PaseoInstallations;
  const adapter = createPaseoSystemUpdates(installations);
  expect(await adapter.available("codex")).toBe("available");
  expect(await adapter.available("copilot")).toBe("none");
  expect(installations.checkForUpdates).toHaveBeenCalledWith("codex", { refresh: true });
  const result = adapter.update("codex");
  listener?.({
    type: "provider.installation.update.progress",
    payload: {
      provider: "codex",
      operation: { status: "succeeded", id: "op-1", startedAt: "t", finishedAt: "u" },
    },
  } as never);
  await expect(result).resolves.toEqual({ status: "succeeded" });
  expect(listener).toBeUndefined();
});

test("a blocked user-installed CLI is listed as skipped, not failed, and is not updated", async () => {
  const paseo = fakePaseo([]);
  paseo.available.mockImplementation(async (provider: string) =>
    provider === "codex" ? { blocked: "Codex 9.0.0 is a new major version" } : "none",
  );
  const f = setup(true, { systemUpdates: paseo });
  await vi.advanceTimersByTimeAsync(1);
  expect(paseo.update).not.toHaveBeenCalled();
  expect(f.onStatus).toHaveBeenCalledWith(
    expect.objectContaining({
      failures: [],
      skipped: [{ provider: "codex", message: "Codex 9.0.0 is a new major version" }],
    }),
  );
});

function fakeNpmInstallations(options: {
  provider: string;
  versions: string[];
  canUpdate?: boolean;
  updateStatus?: "succeeded" | "failed";
}) {
  type Listener = Parameters<PaseoInstallations["observeUpdates"]>[1];
  const listeners = new Set<Listener>();
  let current = 0;
  const installations = {
    inspect: vi.fn(async (provider: string) =>
      provider === options.provider
        ? {
            canUpdate: options.canUpdate ?? true,
            inspection: { status: "installed" as const, version: options.versions[current] },
          }
        : {},
    ),
    checkForUpdates: vi.fn(async () => null),
    getUpdate: vi.fn(() => null),
    observeUpdates: vi.fn((_provider: string, next: Listener) => {
      listeners.add(next);
      return () => listeners.delete(next);
    }),
    update: vi.fn((provider: string) => {
      queueMicrotask(() => {
        if ((options.updateStatus ?? "succeeded") === "succeeded")
          current = Math.min(current + 1, options.versions.length - 1);
        for (const listener of listeners)
          listener({
            type: "provider.installation.update.progress",
            payload: {
              provider,
              operation: {
                status: options.updateStatus ?? "succeeded",
                id: "op-1",
                startedAt: "t",
                finishedAt: "u",
                ...(options.updateStatus === "failed" ? { message: "updater failed" } : {}),
              },
            },
          } as never);
      });
      return {
        provider,
        operation: { status: "running" as const, id: "op-1", startedAt: "t" },
      };
    }),
  };
  return installations as typeof installations & PaseoInstallations;
}

function fakeNpm(latest: string | Error, packageVersion: string | null) {
  return {
    lookupLatest: vi.fn(async (_packageName: string, _signal: AbortSignal) => {
      if (latest instanceof Error) throw latest;
      return latest;
    }),
    npmPackageVersion: vi.fn(async (_binary: string, _packageName: string) => packageVersion),
  };
}

test("user-installed OpenCode v2 from npm updates within its major and is verified after", async () => {
  const installations = fakeNpmInstallations({
    provider: "opencode",
    versions: ["2.4.1", "2.5.0"],
  });
  const npm = fakeNpm("2.5.0", "2.4.1");
  const adapter = createPaseoSystemUpdates(installations, npm);
  expect(await adapter.available("opencode")).toBe("available");
  expect(npm.lookupLatest).toHaveBeenCalledWith("@opencode/cli", expect.any(AbortSignal));
  expect(npm.npmPackageVersion).toHaveBeenCalledWith("opencode", "@opencode/cli");
  await expect(adapter.update("opencode")).resolves.toEqual({ status: "succeeded" });
  expect(installations.update).toHaveBeenCalledWith("opencode");
});

test("Copilot checks @github/copilot and an already current install starts nothing", async () => {
  const installations = fakeNpmInstallations({ provider: "copilot", versions: ["1.2.3"] });
  const npm = fakeNpm("1.2.3", "1.2.3");
  const adapter = createPaseoSystemUpdates(installations, npm);
  expect(await adapter.available("copilot")).toBe("none");
  expect(npm.lookupLatest).toHaveBeenCalledWith("@github/copilot", expect.any(AbortSignal));
  expect(installations.update).not.toHaveBeenCalled();
});

test("a newer major on npm is not installed and the status says so", async () => {
  const installations = fakeNpmInstallations({ provider: "opencode", versions: ["2.4.1"] });
  const adapter = createPaseoSystemUpdates(installations, fakeNpm("3.0.0", "2.4.1"));
  expect(await adapter.available("opencode")).toEqual({
    blocked: expect.stringContaining("OpenCode 3.0.0 is a new major version"),
  });
});

test("an unreadable latest or installed version starts nothing and says so", async () => {
  const offline = createPaseoSystemUpdates(
    fakeNpmInstallations({ provider: "copilot", versions: ["1.2.3"] }),
    fakeNpm(new Error("offline"), "1.2.3"),
  );
  expect(await offline.available("copilot")).toEqual({
    blocked: expect.stringContaining("latest @github/copilot version cannot be read"),
  });
  const unreadable = createPaseoSystemUpdates(
    fakeNpmInstallations({ provider: "copilot", versions: ["unknown"] }),
    fakeNpm("1.2.4", "1.2.3"),
  );
  expect(await unreadable.available("copilot")).toEqual({
    blocked: expect.stringContaining("installed version cannot be read"),
  });
});

test("a self-updated Copilot from npm is still recognised and updated", async () => {
  // Copilot's updater replaces its binary; the npm package.json keeps the version npm installed.
  const installations = fakeNpmInstallations({
    provider: "copilot",
    versions: ["1.0.113", "1.0.124"],
  });
  const adapter = createPaseoSystemUpdates(installations, fakeNpm("1.0.124", "1.0.83"));
  expect(await adapter.available("copilot")).toBe("available");
  await expect(adapter.update("copilot")).resolves.toEqual({ status: "succeeded" });
});

test("a Copilot installed without npm is left unchanged with an accurate reason", async () => {
  const npm = fakeNpm("1.0.124", null);
  const adapter = createPaseoSystemUpdates(
    fakeNpmInstallations({ provider: "copilot", versions: ["1.0.113"] }),
    npm,
  );
  expect(await adapter.available("copilot")).toEqual({
    blocked: expect.stringMatching(/^Copilot left unchanged: .*npm package @github\/copilot/),
  });
  expect(npm.lookupLatest).not.toHaveBeenCalled();
});

test("a restart shows the saved result and checks again when the interval has passed", async () => {
  const saved = {
    lastCheckedAt: "2026-12-12T00:00:00.000Z",
    result: "up_to_date" as const,
    checked: 2,
    updated: [],
    failures: [],
  };
  const recordCheck = vi.fn(async () => {});
  let now = Date.parse(saved.lastCheckedAt) + 60_000;
  const f = setup(true, {
    stateStore: {
      read: async () => ({
        lastCheckedAt: saved.lastCheckedAt,
        status: saved,
        pins: AUTOMATIC_UPDATE_PINS,
      }),
      recordCheck,
    },
    clock: () => now,
  });
  await vi.advanceTimersByTimeAsync(1);
  expect(f.onStatus.mock.calls).toEqual([[saved]]);
  expect(f.host.inspect).not.toHaveBeenCalled();
  now = Date.parse(saved.lastCheckedAt) + AUTOMATIC_UPDATE_INTERVAL_MS;
  await vi.advanceTimersByTimeAsync(AUTOMATIC_UPDATE_INTERVAL_MS - 60_000);
  expect(recordCheck).toHaveBeenCalledWith(
    new Date(now).toISOString(),
    expect.objectContaining({ result: "updated" }),
    AUTOMATIC_UPDATE_PINS,
  );
});

test.each([
  ["a release that saved no pins", undefined],
  ["a release with other pins", "claude@0.0.1"],
])("a restart checks at once after %s", async (_case, pins) => {
  const lastCheckedAt = "2026-12-12T00:00:00.000Z";
  const f = setup(true, {
    stateStore: {
      read: async () => ({ lastCheckedAt, ...(pins ? { pins } : {}) }),
      recordCheck: async () => {},
    },
    clock: () => Date.parse(lastCheckedAt) + 60_000,
  });
  await vi.advanceTimersByTimeAsync(1);
  expect(f.onInstalled.mock.calls).toEqual([["codex"], ["claude"]]);
});

test("a loaded chat does not hold a Claude copy that the host cannot start", async () => {
  const f = setup(true, { hasRunningSessionsForProvider: (provider) => provider === "claude" });
  await vi.advanceTimersByTimeAsync(1);
  expect(f.onInstalled.mock.calls).toEqual([["codex"], ["claude"]]);
});

test("a CLI with a live session is not updated and is reported as skipped", async () => {
  const paseo = fakePaseo(["codex", "claude"]);
  const f = setup(true, {
    systemUpdates: paseo,
    hasRunningSessionsForProvider: (provider) => provider === "codex" || provider === "claude",
  });
  f.versions.claude!.source = "system";
  await vi.advanceTimersByTimeAsync(1);
  expect(paseo.update).not.toHaveBeenCalled();
  expect(f.prepare).not.toHaveBeenCalled();
  expect(f.onStatus).toHaveBeenCalledWith(
    expect.objectContaining({
      failures: [],
      skipped: [
        expect.objectContaining({ provider: "codex" }),
        expect.objectContaining({ provider: "claude" }),
      ],
    }),
  );
});

test("loaded sessions, including custom providers on the same CLI, hold its update", () => {
  const providers = { skylight: { extends: "claude" } };
  const idle = [{ provider: "skylight", lifecycle: "idle" }];
  expect(hasLiveSessionsForProvider(idle, providers, "claude")).toBe(true);
  expect(hasLiveSessionsForProvider(idle, providers, "codex")).toBe(false);
  expect(
    hasLiveSessionsForProvider([{ provider: "codex", lifecycle: "closed" }], {}, "codex"),
  ).toBe(false);
});

test("a CLI not installed from the npm package is not updated through npm", async () => {
  const npm = fakeNpm("2.5.0", null);
  const adapter = createPaseoSystemUpdates(
    fakeNpmInstallations({ provider: "opencode", versions: ["2.4.1"] }),
    npm,
  );
  expect(await adapter.available("opencode")).toEqual({
    blocked: expect.stringContaining("installed from the npm package @opencode/cli"),
  });
  expect(npm.lookupLatest).not.toHaveBeenCalled();
});

test("OpenCode v1 is left to its legacy recipe by the npm check", async () => {
  const npm = fakeNpm("2.5.0", "1.18.29");
  const installations = fakeNpmInstallations({ provider: "opencode", versions: ["1.18.29"] });
  const adapter = createPaseoSystemUpdates(installations, npm);
  expect(await adapter.available("opencode")).toBe("none");
  expect(npm.lookupLatest).not.toHaveBeenCalled();
  expect(installations.update).not.toHaveBeenCalled();
});

test("an update that leaves the version unchanged or crosses a major is a failure", async () => {
  const unchanged = fakeNpmInstallations({
    provider: "opencode",
    versions: ["2.4.1"],
  });
  const same = createPaseoSystemUpdates(unchanged, fakeNpm("2.5.0", "2.4.1"));
  expect(await same.available("opencode")).toBe("available");
  await expect(same.update("opencode")).resolves.toEqual({
    status: "failed",
    message: expect.stringContaining("still 2.4.1"),
  });
  const crossed = createPaseoSystemUpdates(
    fakeNpmInstallations({ provider: "opencode", versions: ["2.4.1", "3.0.0"] }),
    fakeNpm("2.5.0", "2.4.1"),
  );
  expect(await crossed.available("opencode")).toBe("available");
  await expect(crossed.update("opencode")).resolves.toEqual({
    status: "failed",
    message: expect.stringContaining("a different major version"),
  });
});
