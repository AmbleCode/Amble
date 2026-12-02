import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import {
  createServiceKeepAliveThrottle,
  serviceForUrl,
  stoppedServiceForReload,
  waitForReloadService,
} from "./service-reload";

const service: WorkspaceScriptPayload = {
  scriptName: "landing",
  type: "service",
  hostname: "landing--lyrestudio-9acac751.localhost",
  port: 3000,
  proxyUrl: "http://landing--lyrestudio-9acac751.localhost:6777/",
  lifecycle: "stopped",
  health: null,
  exitCode: null,
  terminalId: null,
};

describe("serviceForUrl", () => {
  it.each(["running", "stopped"] as const)("matches only %s services", (lifecycle) => {
    const scripts = [{ ...service, lifecycle }];
    expect(serviceForUrl(service.proxyUrl!, scripts, lifecycle)).toBe("landing");
    expect(
      serviceForUrl(service.proxyUrl!, scripts, lifecycle === "running" ? "stopped" : "running"),
    ).toBeNull();
  });

  it.each(["proxyUrl", "localProxyUrl", "publicProxyUrl"] as const)(
    "matches a running service's %s by origin",
    (field) => {
      const url = "https://landing.example.com:8443/";
      expect(
        serviceForUrl(
          `${url}page?q=1#section`,
          [{ ...service, lifecycle: "running", proxyUrl: null, [field]: url }],
          "running",
        ),
      ).toBe("landing");
    },
  );

  it("does not match missing services or ordinary scripts", () => {
    expect(serviceForUrl(service.proxyUrl!, [], "running")).toBeNull();
    expect(
      serviceForUrl(
        service.proxyUrl!,
        [{ ...service, lifecycle: "running", type: "script" }],
        "running",
      ),
    ).toBeNull();
  });

  it.each([
    "file:///tmp/page.html",
    "about:blank",
    "not a URL",
    "http://other.localhost:6777/",
    "http://landing--lyrestudio-9acac751.localhost:6778/",
    "https://landing--lyrestudio-9acac751.localhost:6777/",
  ])("does not match a running service for %s", (url) => {
    expect(serviceForUrl(url, [{ ...service, lifecycle: "running" }], "running")).toBeNull();
  });
});

describe("createServiceKeepAliveThrottle", () => {
  it("allows the first call, drops calls within 20 seconds, and allows later calls", () => {
    let time = 0;
    const shouldKeepAlive = createServiceKeepAliveThrottle(() => time);
    expect(shouldKeepAlive("landing")).toBe(true);
    expect(shouldKeepAlive("landing")).toBe(false);
    time = 19_999;
    expect(shouldKeepAlive("landing")).toBe(false);
    time = 20_000;
    expect(shouldKeepAlive("landing")).toBe(true);
    time = 20_001;
    expect(shouldKeepAlive("landing")).toBe(false);
    time = 40_001;
    expect(shouldKeepAlive("landing")).toBe(true);
  });

  it("throttles different script names independently", () => {
    let time = 1000;
    const shouldKeepAlive = createServiceKeepAliveThrottle(() => time);
    expect(shouldKeepAlive("landing")).toBe(true);
    time = 2000;
    expect(shouldKeepAlive("api")).toBe(true);
    expect(shouldKeepAlive("landing")).toBe(false);
    time = 21_000;
    expect(shouldKeepAlive("landing")).toBe(true);
    expect(shouldKeepAlive("api")).toBe(false);
    time = 22_000;
    expect(shouldKeepAlive("api")).toBe(true);
  });
});

describe("stoppedServiceForReload", () => {
  it.each(["proxyUrl", "localProxyUrl", "publicProxyUrl"] as const)(
    "matches %s, ignoring path, query and fragment",
    (field) => {
      const url = "https://landing.example.com:8443/";
      expect(
        stoppedServiceForReload(`${url}page?q=1#section`, [
          { ...service, proxyUrl: null, [field]: url },
        ]),
      ).toBe("landing");
    },
  );

  it.each([
    "http://other.localhost:6777/",
    "http://landing--lyrestudio-9acac751.localhost:6778/",
    "https://landing--lyrestudio-9acac751.localhost:6777/",
    "http://localhost:3000/",
    "https://example.com/",
    "not a URL",
    "file:///tmp/page.html",
  ])("does not start a service for %s", (url) => {
    expect(stoppedServiceForReload(url, [service])).toBeNull();
  });

  it("does not start a running service or ordinary script", () => {
    expect(
      stoppedServiceForReload(service.proxyUrl!, [{ ...service, lifecycle: "running" }]),
    ).toBeNull();
    expect(stoppedServiceForReload(service.proxyUrl!, [{ ...service, type: "script" }])).toBeNull();
  });

  it.each([{ idleStopped: true }, { exitCode: 1 }, {}])(
    "restarts a stopped service regardless of stop reason: %j",
    (reason) => {
      expect(stoppedServiceForReload(service.proxyUrl!, [{ ...service, ...reason }])).toBe(
        "landing",
      );
    },
  );

  it("ignores malformed or absent proxy aliases", () => {
    expect(
      stoppedServiceForReload(service.proxyUrl!, [
        { ...service, proxyUrl: "bad", localProxyUrl: null, publicProxyUrl: undefined },
      ]),
    ).toBeNull();
    expect(stoppedServiceForReload(service.proxyUrl!, [])).toBeNull();
  });

  it("considers only the pane workspace's script list", () => {
    const workspaces = new Map([
      ["pane", { scripts: [] as WorkspaceScriptPayload[] }],
      ["other", { scripts: [service] }],
    ]);
    expect(stoppedServiceForReload(service.proxyUrl!, workspaces.get("pane")!.scripts)).toBeNull();
    expect(stoppedServiceForReload(service.proxyUrl!, workspaces.get("other")!.scripts)).toBe(
      "landing",
    );
  });
});

describe("waitForReloadService", () => {
  afterEach(() => vi.useRealTimers());

  function harness() {
    vi.useFakeTimers();
    let scripts = [service];
    let listener = () => {};
    const unsubscribe = vi.fn();
    const subscribe = vi.fn((next: () => void) => {
      listener = next;
      return unsubscribe;
    });
    const controller = new AbortController();
    const wait = waitForReloadService(() => scripts, subscribe, "landing", controller.signal);
    return {
      wait,
      controller,
      unsubscribe,
      update: (next: WorkspaceScriptPayload[]) => {
        scripts = next;
        listener();
      },
    };
  }

  it("waits for the matching service to run and disposes its subscription/timer", async () => {
    const h = harness();
    h.update([{ ...service, scriptName: "other", lifecycle: "running" }]);
    expect(h.unsubscribe).not.toHaveBeenCalled();
    h.update([{ ...service, lifecycle: "running", health: "unhealthy" }]);
    await h.wait;
    expect(h.unsubscribe).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("finishes after ten seconds even when the service remains stopped", async () => {
    const h = harness();
    await vi.advanceTimersByTimeAsync(9999);
    expect(h.unsubscribe).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await h.wait;
    expect(h.unsubscribe).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels and disposes the wait when the pane scope is left", async () => {
    const h = harness();
    h.controller.abort();
    await h.wait;
    expect(h.unsubscribe).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not subscribe when already running or cancelled", async () => {
    const subscribe = vi.fn();
    const controller = new AbortController();
    await waitForReloadService(
      () => [{ ...service, lifecycle: "running" }],
      subscribe,
      "landing",
      controller.signal,
    );
    controller.abort();
    await waitForReloadService(() => [service], subscribe, "landing", controller.signal);
    expect(subscribe).not.toHaveBeenCalled();
  });
});
