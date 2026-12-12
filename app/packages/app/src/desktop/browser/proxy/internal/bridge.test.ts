import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesktopBrowserProxyStatusSnapshot } from "@/desktop/host";
import {
  ensureHostBrowserProxy,
  getCachedBrowserProxyStatus,
  prepareHostBrowserPartition,
} from "./bridge";
import { resolveBrowserProxyPaneState } from "./use-host-browser-proxy";

const desktop = vi.hoisted(() => ({
  reply: null as unknown,
  listeners: new Map<string, (payload: unknown) => void>(),
}));

vi.mock("@/constants/platform", () => ({ getIsElectron: () => true }));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({
    events: {
      on: async (event: string, listener: (payload: unknown) => void) => {
        desktop.listeners.set(event, listener);
        return () => {};
      },
    },
    browser: {
      profilePartition: "persist:paseo-browser",
      ensureHostProxy: async () => desktop.reply,
    },
  }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getHosts: () => [],
    getSnapshot: () => null,
    subscribeAll: () => () => {},
    subscribeHostList: () => () => {},
  }),
  useHosts: () => [],
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: {} }), subscribe: () => () => {} },
}));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("./classify", () => ({
  classifyHostBrowserRouting: () => ({
    kind: "remote",
    support: "supported",
    target: "tcp://10.0.0.5:6767",
  }),
  routedOriginServerId: () => null,
  shouldOpenUrlInProxiedWorkspaceBrowser: () => false,
  toBrowserRoutingHost: () => ({ activeConnection: null, connectionStatus: "online" }),
}));

const UNREADABLE = "The desktop app returned an unreadable browser proxy status.";
const target = "tcp://10.0.0.5:6767";

const readable: DesktopBrowserProxyStatusSnapshot = {
  serverId: "srv-readable",
  profilePartitions: { default: "persist:paseo-browser-host-0123456789abcdef" },
  status: "ready",
  error: null,
  socksPort: 41234,
};

/** The reply of a desktop shell that still reports one partition per host. */
const singlePartition = {
  serverId: "srv-old",
  partition: "persist:paseo-browser-host-0123456789abcdef",
  status: "ready",
  error: null,
  socksPort: 41234,
};

describe("browser proxy replies from the desktop shell", () => {
  beforeEach(() => {
    desktop.reply = singlePartition;
  });

  it("caches a reply with the shared snapshot shape", async () => {
    desktop.reply = readable;

    await ensureHostBrowserProxy({ serverId: "srv-readable", target });

    expect(getCachedBrowserProxyStatus("srv-readable")).toEqual(readable);
  });

  it("shows the pane's proxy error for a reply it cannot read", async () => {
    const failure = await ensureHostBrowserProxy({ serverId: "srv-old", target }).then(
      () => null,
      (error: Error) => error.message,
    );

    expect(failure).toBe(UNREADABLE);
    expect(getCachedBrowserProxyStatus("srv-old")).toBeNull();
    const onRetry = () => {};
    expect(
      resolveBrowserProxyPaneState({
        routing: { kind: "remote", support: "supported", target },
        effectiveRoutingMode: "host",
        profileSlug: "default",
        hostLabel: "devbox",
        proxyStatusSnapshot: getCachedBrowserProxyStatus("srv-old"),
        ensureError: failure,
        onRetry,
      }),
    ).toMatchObject({ kind: "proxy_error", message: UNREADABLE, retry: onRetry });
  });

  it("reports a proxy error when preparing a partition from such a reply", async () => {
    await expect(prepareHostBrowserPartition("srv-old")).resolves.toEqual({
      ok: false,
      reason: "proxy_error",
      message: UNREADABLE,
    });
  });

  it("ignores a status event it cannot read", async () => {
    desktop.reply = readable;
    await ensureHostBrowserProxy({ serverId: "srv-readable", target });

    desktop.listeners.get("browser-proxy-status")?.({
      ...singlePartition,
      serverId: "srv-readable",
    });

    expect(getCachedBrowserProxyStatus("srv-readable")).toEqual(readable);
  });
});
