/** @vitest-environment jsdom */
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useHostPermissionsCache } from "@/runtime/host-permissions-cache";
import { SettingsAccess, useHostPermissionsLevel, useSettingsPermissions } from "./settings-access";
import {
  allowsHostSettingsDestination,
  visibleHostSettingsDestinations,
  type SettingsAction,
} from "./settings-destinations";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));

const sessions = vi.hoisted(() => ({
  store: null as null | {
    getState: () => { sessions: Record<string, unknown> };
    setState: (partial: { sessions: Record<string, unknown> }) => void;
  },
}));

vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  const store = create<{ sessions: Record<string, unknown> }>()(() => ({ sessions: {} }));
  sessions.store = store;
  return { useSessionStore: store };
});

function handshake(serverId: string, permissions: string[] | undefined) {
  sessions.store!.setState({
    sessions: {
      ...sessions.store!.getState().sessions,
      [serverId]: { serverInfo: { serverId, ...(permissions ? { permissions } : {}) } },
    },
  });
}

function endSession(serverId: string) {
  const next = { ...sessions.store!.getState().sessions };
  delete next[serverId];
  sessions.store!.setState({ sessions: next });
}

const VIEWER: string[] = [];
const DEVELOPER = ["workspace.read", "workspace.write", "daemon.read"];
const OWNER = ["daemon.manage", "workspace.read", "workspace.write"];

const visibility = {
  remoteDesktopAvailable: true,
  wholeDesktopAvailable: true,
  temporaryContainersAvailable: true,
  isNative: false,
  pairDeviceAvailable: true,
  experimentsAvailable: true,
};

beforeEach(() => {
  sessions.store!.setState({ sessions: {} });
  useHostPermissionsCache.setState({ entries: {}, clockFloor: undefined });
});

afterEach(cleanup);

describe("useSettingsPermissions", () => {
  test("a live handshake is recorded in the cache and drives the level", () => {
    handshake("host-a", OWNER);
    const { result } = renderHook(() => useHostPermissionsLevel("host-a"));
    expect(result.current).toEqual({ source: "live", permissions: OWNER });
  });

  test("session end (asleep, offline, restart) falls back to the last granted level", () => {
    // The session store records through updateSessionServerInfo in production; seed
    // the cache the same way a handshake would have.
    useHostPermissionsCache.getState().record("host-a", DEVELOPER);
    const { result } = renderHook(() => useHostPermissionsLevel("host-a"));
    expect(result.current).toEqual({ source: "cached", permissions: [...DEVELOPER].sort() });
  });

  test("an app restart before the first handshake uses the cache, then the live value wins", () => {
    useHostPermissionsCache.getState().record("host-a", OWNER);
    const { result } = renderHook(() => useSettingsPermissions("host-a"));
    expect(result.current).toEqual([...OWNER].sort());
    act(() => handshake("host-a", VIEWER));
    expect(result.current).toEqual([]);
  });

  test("a live downgrade overrides a broader cache while connected", () => {
    useHostPermissionsCache.getState().record("host-a", OWNER);
    handshake("host-a", ["workspace.read"]);
    const { result } = renderHook(() => useSettingsPermissions("host-a"));
    expect(result.current).toEqual(["workspace.read"]);
  });

  test("a live handshake without permissions is unknown, not the old cached grant", () => {
    useHostPermissionsCache.getState().record("host-a", OWNER);
    handshake("host-a", undefined);
    const { result } = renderHook(() => useHostPermissionsLevel("host-a"));
    expect(result.current).toEqual({ source: "live", permissions: undefined });
    expect(allowsHostSettingsDestination(result.current.permissions, "providers")).toBe(false);
  });

  test("no cache and no handshake is unknown and keeps administration closed (Bots stays open)", () => {
    const { result } = renderHook(() => useHostPermissionsLevel("host-a"));
    expect(result.current).toEqual({ source: "unknown", permissions: undefined });
    expect(
      visibleHostSettingsDestinations({
        ...visibility,
        permissions: result.current.permissions,
      }).map((item) => item.id),
    ).toEqual(["daemon", "devices", "bots", "experiments", "remote-desktop"]);
  });

  test("one computer's grant never leaks into another", () => {
    useHostPermissionsCache.getState().record("owner-host", OWNER);
    const owner = renderHook(() => useHostPermissionsLevel("owner-host"));
    const other = renderHook(() => useHostPermissionsLevel("other-host"));
    expect(owner.result.current.source).toBe("cached");
    expect(other.result.current).toEqual({ source: "unknown", permissions: undefined });
  });

  test("an expired cache is unknown", () => {
    const now = Date.now();
    useHostPermissionsCache.setState({
      entries: {
        "host-a": {
          permissions: OWNER,
          recordedAt: now - 40 * 24 * 60 * 60 * 1000,
          expiresAt: now - 10 * 24 * 60 * 60 * 1000,
        },
      },
      clockFloor: now - 10 * 24 * 60 * 60 * 1000,
    });
    const { result } = renderHook(() => useHostPermissionsLevel("host-a"));
    expect(result.current.source).toBe("unknown");
  });

  test("revocation clears the grant: no cache and no live permissions leaves recovery only", () => {
    useHostPermissionsCache.getState().record("host-a", OWNER);
    handshake("host-a", OWNER);
    const { result } = renderHook(() => useHostPermissionsLevel("host-a"));
    expect(result.current.source).toBe("live");
    // What the runtime does when the host ends access (see host-runtime revoke path).
    act(() => {
      useHostPermissionsCache.getState().forget("host-a");
      handshake("host-a", undefined);
    });
    expect(result.current).toEqual({ source: "live", permissions: undefined });
    act(() => endSession("host-a"));
    expect(result.current).toEqual({ source: "unknown", permissions: undefined });
  });
});

describe("Overview and recovery for every role", () => {
  const roles: Array<{ role: string; level: string[] | undefined; cached: boolean }> = [
    { role: "Viewer (live)", level: VIEWER, cached: false },
    { role: "Developer (live)", level: DEVELOPER, cached: false },
    { role: "Owner (live)", level: OWNER, cached: false },
    { role: "Viewer (offline, cached grant)", level: VIEWER, cached: true },
    { role: "Developer (offline, cached grant)", level: DEVELOPER, cached: true },
    { role: "Owner (offline, cached grant)", level: OWNER, cached: true },
    { role: "unknown (offline, no cache)", level: undefined, cached: true },
  ];

  test.each(roles)(
    "$role sees Overview with wake and reconnect; administration follows the level",
    ({ level, cached }) => {
      if (level && cached) useHostPermissionsCache.getState().record("host-a", level);
      if (level && !cached) handshake("host-a", level);
      const { result } = renderHook(() => useSettingsPermissions("host-a"));
      const permissions = result.current;
      const Page = ({ action }: { action: SettingsAction }) => (
        <SettingsAccess permissions={permissions} action={action}>
          <button type="button">content</button>
        </SettingsAccess>
      );
      const overview = render(<Page action="computerRecovery" />);
      expect(overview.queryByRole("button", { name: "content" })).not.toBeNull();
      expect(overview.queryByTestId("settings-access-denied")).toBeNull();
      overview.unmount();

      const administration = render(<Page action="hostAdministration" />);
      const allowed = Boolean(level?.includes("daemon.manage"));
      expect(administration.queryByRole("button", { name: "content" }) !== null).toBe(allowed);
      expect(administration.queryByTestId("settings-access-denied") !== null).toBe(!allowed);
    },
  );
});
