import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ProviderInstaller } from "./installer.js";
import { HostProviderInstallation, PROVIDER_INSPECTION_TTL_MS } from "./service.js";
import type { ProviderInstallationHost } from "./types.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function fixture(options: { config?: () => unknown } = {}) {
  const installed = { installedVersion: "0.100.0", source: "system" as const };
  const host = {
    inspect: vi.fn(async () => ({ ...installed })),
    check: vi.fn(async () => true),
    configuration: vi.fn(async () => "cfg"),
    activate: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const prepare = vi.fn(async () => ({
    command: ["/managed/node", "/managed/codex.js"],
    runtimePath: "/managed",
    discard: vi.fn(async () => {}),
  }));
  const installer = new ProviderInstaller({
    destination: "/owned/tools",
    connect: async () => host as ProviderInstallationHost,
    prepare,
  });
  const config = { get: options.config ?? (() => ({ providers: {} })) };
  const service = new HostProviderInstallation({
    paseoHome: "/owned",
    serverId: "host",
    daemonConfigStore: config as never,
    installer,
    inspectHost: () => host as ProviderInstallationHost,
  });
  return { host, installed, installer, service };
}

test("repeated includeUpdates polls share one version inspection until the TTL expires", async () => {
  const f = fixture({
    config: (() => {
      const stable = { providers: {} };
      return () => stable;
    })(),
  });
  const first = await f.service.status("owner", true);
  const recipes = first.recipes.length;
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes);
  await f.service.status("owner", true);
  await f.service.status("other", true);
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes);

  vi.advanceTimersByTime(PROVIDER_INSPECTION_TTL_MS + 1);
  await f.service.status("owner", true);
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes * 2);
  await f.service.close();
});

test("after the TTL a poll answers from the last inspection and refreshes behind it", async () => {
  const stable = { providers: {} };
  const f = fixture({ config: () => stable });
  await f.service.status("owner", true);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.host.inspect.mockImplementation(async () => {
    await gate;
    return { installedVersion: "0.154.0", source: "system" as const };
  });
  vi.advanceTimersByTime(PROVIDER_INSPECTION_TTL_MS + 1);
  const version = async () =>
    (await f.service.status("owner", true)).recipes.find(({ id }) => id === "codex")
      ?.installedVersion;
  let answered: string | null | undefined;
  void version().then((value) => (answered = value));
  await vi.advanceTimersByTimeAsync(1);
  expect(answered).toBe("0.100.0");

  release();
  await vi.advanceTimersByTimeAsync(1);
  await expect(version()).resolves.toBe("0.154.0");
  await f.service.close();
});

test("concurrent polls join one in-flight inspection and each get a result", async () => {
  const stable = { providers: {} };
  const f = fixture({ config: () => stable });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.host.inspect.mockImplementation(async () => {
    await gate;
    return { ...f.installed };
  });
  const polls = [
    f.service.status("a", true),
    f.service.status("b", true),
    f.service.status("c", true),
  ];
  release();
  const results = await Promise.all(polls);
  const recipes = results[0]!.recipes.length;
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes);
  expect(f.host.close).toHaveBeenCalledTimes(1);
  for (const result of results) {
    expect(result.recipes.find(({ id }) => id === "codex")).toMatchObject({
      installedVersion: "0.100.0",
      updateAvailable: true,
    });
  }
  await f.service.close();
});

test("a failed inspection is shared by joiners but never cached", async () => {
  const stable = { providers: {} };
  const f = fixture({ config: () => stable });
  f.host.inspect.mockRejectedValueOnce(new Error("probe failed"));
  await expect(f.service.status("owner", true)).rejects.toThrow("probe failed");
  expect(f.host.close).toHaveBeenCalled();
  const ok = await f.service.status("owner", true);
  expect(ok.recipes.find(({ id }) => id === "codex")?.installedVersion).toBe("0.100.0");
  await f.service.close();
});

test("a daemon config change invalidates the cached inspection", async () => {
  let config: object = { providers: {} };
  const f = fixture({ config: () => config });
  const first = await f.service.status("owner", true);
  const recipes = first.recipes.length;
  f.installed.installedVersion = "0.154.0";
  await f.service.status("owner", true);
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes);
  config = { providers: { codex: { command: ["/custom/codex"] } } };
  const after = await f.service.status("owner", true);
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes * 2);
  expect(after.recipes.find(({ id }) => id === "codex")?.installedVersion).toBe("0.154.0");
  await f.service.close();
});

test("starting an update decides on a fresh inspection and drops the cache", async () => {
  const stable = { providers: {} };
  const f = fixture({ config: () => stable });
  const recipes = (await f.service.status("owner", true)).recipes.length;
  // The cached view still says an update is available; the CLI was updated elsewhere.
  f.installed.installedVersion = "0.154.0";
  await expect(f.service.start("owner", "codex", true)).rejects.toThrow(
    "PROVIDER_INSTALL_UPDATE_UNAVAILABLE",
  );
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes * 2);
  // The decision refreshed the host view, so later polls see the new version at once.
  const after = await f.service.status("owner", true);
  expect(after.recipes.find(({ id }) => id === "codex")).toMatchObject({
    installedVersion: "0.154.0",
    updateAvailable: false,
  });
  await f.service.close();
});

test("a finished install is never hidden by an inspection cached before it started", async () => {
  const stable = { providers: {} };
  const f = fixture({ config: () => stable });
  await f.service.status("owner", true);
  // An install started outside the service (the automatic updater uses the installer directly).
  f.host.inspect.mockImplementation(async () => ({
    installedVersion: "0.154.0",
    source: "managed" as const,
  }));
  f.installer.start("owner", "host", "codex", true);
  // While the job runs nothing is served from cache and nothing is stored.
  const during = await f.service.status("owner", true);
  expect(during.recipes.find(({ id }) => id === "codex")?.installedVersion).toBe("0.154.0");
  await f.installer.wait("owner");
  f.host.inspect.mockClear();
  const after = await f.service.status("owner", true);
  expect(f.host.inspect).toHaveBeenCalled();
  expect(after.recipes.find(({ id }) => id === "codex")).toMatchObject({
    installedVersion: "0.154.0",
    source: "managed",
    updateAvailable: false,
  });
  await f.service.close();
});

test("revoke and cancel drop cached inspections", async () => {
  const stable = { providers: {} };
  const f = fixture({ config: () => stable });
  const recipes = (await f.service.status("owner", true)).recipes.length;
  f.service.revoke("owner");
  await f.service.status("owner", true);
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes * 2);
  f.service.cancel("owner", "codex");
  await f.service.status("owner", true);
  expect(f.host.inspect).toHaveBeenCalledTimes(recipes * 3);
  await f.service.close();
});
