import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  HOST_PERMISSIONS_CACHE_TTL_MS,
  HOST_PERMISSIONS_CLOCK_TOLERANCE_MS,
  HOST_PERMISSIONS_REFRESH_INTERVAL_MS,
  forgetHostPermissions,
  pruneHostPermissionsCache,
  readCachedHostPermissions,
  reconcileLiveHostPermissions,
  resolveHostPermissionsLevel,
  useHostPermissionsCache,
} from "./host-permissions-cache";

const storage = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    values,
    backend: {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: async (key: string) => {
        values.delete(key);
      },
    },
  };
});

vi.mock("@react-native-async-storage/async-storage", () => ({ default: storage.backend }));

const DAY = 24 * 60 * 60 * 1000;
const T0 = 1_800_000_000_000;

beforeEach(() => {
  storage.values.clear();
  useHostPermissionsCache.setState({ entries: {}, clockFloor: undefined });
  vi.useRealTimers();
});

function read(serverId: string, now: number) {
  const { entries, clockFloor } = useHostPermissionsCache.getState();
  return readCachedHostPermissions(entries, serverId, now, clockFloor);
}

describe("host permissions cache", () => {
  test("returns the last recorded grant while the computer is offline", () => {
    useHostPermissionsCache.getState().record("host-a", ["workspace.write", "daemon.manage"], T0);

    expect(read("host-a", T0 + DAY)).toEqual(["daemon.manage", "workspace.write"]);
  });

  test("caches a restricted grant instead of treating it as missing", () => {
    useHostPermissionsCache.getState().record("host-a", [], T0);

    expect(read("host-a", T0)).toEqual([]);
  });

  test("a newer grant replaces a broader cached grant", () => {
    const state = useHostPermissionsCache.getState();
    state.record("host-a", ["daemon.manage", "workspace.write"], T0);
    state.record("host-a", ["workspace.read"], T0 + 1);

    expect(read("host-a", T0 + 2)).toEqual(["workspace.read"]);
  });

  test("is isolated per computer", () => {
    const state = useHostPermissionsCache.getState();
    state.record("owner-host", ["daemon.manage"], T0);
    state.record("viewer-host", [], T0);

    expect(read("owner-host", T0)).toEqual(["daemon.manage"]);
    expect(read("viewer-host", T0)).toEqual([]);
    expect(read("other-host", T0)).toBeUndefined();
    forgetHostPermissions("owner-host");
    expect(read("owner-host", T0)).toBeUndefined();
    expect(read("viewer-host", T0)).toEqual([]);
  });

  test("an unknown computer is unknown, never a cached grant", () => {
    expect(readCachedHostPermissions({}, "host-a")).toBeUndefined();
    expect(readCachedHostPermissions({}, null)).toBeUndefined();
  });

  test("forgetting an unpaired computer removes its grant", () => {
    const state = useHostPermissionsCache.getState();
    state.record("host-a", ["daemon.manage"], T0);
    state.forget("host-a");

    expect(read("host-a", T0)).toBeUndefined();
  });

  test("pruning drops removed hosts and expired entries", () => {
    useHostPermissionsCache.setState({
      entries: {
        keep: { permissions: ["daemon.manage"], recordedAt: T0, expiresAt: T0 + DAY * 30 },
        removed: { permissions: ["daemon.manage"], recordedAt: T0, expiresAt: T0 + DAY * 30 },
        expired: { permissions: ["daemon.manage"], recordedAt: T0 - DAY * 40, expiresAt: T0 - DAY },
      },
      clockFloor: T0,
    });
    useHostPermissionsCache.getState().prune(["keep", "expired"], T0);

    const { entries } = useHostPermissionsCache.getState();
    expect(read("keep", T0)).toEqual(["daemon.manage"]);
    expect(entries.removed).toBeUndefined();
    expect(entries.expired).toBeUndefined();
  });

  test("pruning after hydration is what production startup calls", async () => {
    useHostPermissionsCache.setState({
      entries: {
        keep: { permissions: [], recordedAt: Date.now(), expiresAt: Date.now() + DAY },
        removed: { permissions: [], recordedAt: Date.now(), expiresAt: Date.now() + DAY },
      },
    });
    await useHostPermissionsCache.persist.rehydrate();
    pruneHostPermissionsCache(["keep"]);
    expect(Object.keys(useHostPermissionsCache.getState().entries)).toEqual(["keep"]);
  });
});

describe("live handshake reconciliation", () => {
  test("a live value overwrites a broader cached grant", () => {
    const state = useHostPermissionsCache.getState();
    state.record("host-a", ["daemon.manage", "workspace.write"], T0);
    reconcileLiveHostPermissions("host-a", ["workspace.read"]);

    expect(
      readCachedHostPermissions(
        useHostPermissionsCache.getState().entries,
        "host-a",
        Date.now(),
        useHostPermissionsCache.getState().clockFloor,
      ),
    ).toEqual(["workspace.read"]);
  });

  test("a live handshake without permissions removes the cached grant", () => {
    useHostPermissionsCache.getState().record("host-a", ["daemon.manage"], Date.now());
    reconcileLiveHostPermissions("host-a", undefined);

    expect(useHostPermissionsCache.getState().entries["host-a"]).toBeUndefined();
  });

  test("a live empty list is a known restricted level, not unknown", () => {
    reconcileLiveHostPermissions("host-a", []);

    expect(useHostPermissionsCache.getState().entries["host-a"]?.permissions).toEqual([]);
  });

  test("an equal live value within the refresh interval does not rewrite the entry", () => {
    const state = useHostPermissionsCache.getState();
    state.record("host-a", ["daemon.manage"], T0);
    const before = useHostPermissionsCache.getState().entries["host-a"];
    state.record("host-a", ["daemon.manage"], T0 + HOST_PERMISSIONS_REFRESH_INTERVAL_MS - 1);
    expect(useHostPermissionsCache.getState().entries["host-a"]).toBe(before);
    state.record("host-a", ["daemon.manage"], T0 + HOST_PERMISSIONS_REFRESH_INTERVAL_MS);
    expect(useHostPermissionsCache.getState().entries["host-a"]?.recordedAt).toBe(
      T0 + HOST_PERMISSIONS_REFRESH_INTERVAL_MS,
    );
  });
});

describe("bounded lifetime and clock jumps", () => {
  test("expires the cached grant after 30 days", () => {
    useHostPermissionsCache.getState().record("host-a", ["daemon.manage"], T0);

    expect(read("host-a", T0 + HOST_PERMISSIONS_CACHE_TTL_MS - 1)).toEqual(["daemon.manage"]);
    expect(read("host-a", T0 + HOST_PERMISSIONS_CACHE_TTL_MS)).toBeUndefined();
  });

  test("a backwards clock jump does not extend the lifetime", () => {
    const state = useHostPermissionsCache.getState();
    state.record("host-a", ["daemon.manage"], T0);
    // The app keeps running (or restarts) and observes later times.
    state.touchClock(T0 + 20 * DAY);
    expect(read("host-a", T0 + 20 * DAY)).toEqual(["daemon.manage"]);

    // The clock is set back to day 5: a naive expiry would extend the grant to day 65.
    expect(read("host-a", T0 + 5 * DAY)).toBeUndefined();
    expect(read("host-a", T0 - DAY)).toBeUndefined();
    // Moving forward again does not resurrect it until a live handshake re-anchors it.
    state.touchClock(T0 + 5 * DAY);
    expect(read("host-a", T0 + 5 * DAY)).toBeUndefined();
  });

  test("a small clock correction within the tolerance is not a jump", () => {
    const state = useHostPermissionsCache.getState();
    state.record("host-a", ["daemon.manage"], T0);
    expect(read("host-a", T0 - HOST_PERMISSIONS_CLOCK_TOLERANCE_MS + 1)).toEqual(["daemon.manage"]);
    expect(read("host-a", T0 - HOST_PERMISSIONS_CLOCK_TOLERANCE_MS - 1)).toBeUndefined();
  });

  test("a live handshake re-anchors the entry after a clock correction", () => {
    const state = useHostPermissionsCache.getState();
    state.record("host-a", ["daemon.manage"], T0 + 20 * DAY);
    expect(read("host-a", T0)).toBeUndefined();
    state.record("host-a", ["daemon.manage"], T0);
    expect(read("host-a", T0)).toEqual(["daemon.manage"]);
    expect(read("host-a", T0 + HOST_PERMISSIONS_CACHE_TTL_MS)).toBeUndefined();
  });

  test("an entry recorded in the future relative to now is unknown", () => {
    useHostPermissionsCache.setState({
      entries: {
        "host-a": {
          permissions: ["daemon.manage"],
          recordedAt: T0 + 10 * DAY,
          expiresAt: T0 + 40 * DAY,
        },
      },
      clockFloor: undefined,
    });
    expect(read("host-a", T0)).toBeUndefined();
  });

  test("pruning on a backwards clock keeps saved computers but reads stay unknown", () => {
    const state = useHostPermissionsCache.getState();
    state.record("host-a", ["daemon.manage"], T0 + 20 * DAY);
    state.prune(["host-a"], T0);
    expect(useHostPermissionsCache.getState().entries["host-a"]).toBeDefined();
    expect(read("host-a", T0)).toBeUndefined();
  });
});

describe("resolved level", () => {
  test("offline with a cached grant uses the cache", () => {
    expect(
      resolveHostPermissionsLevel({
        handshakeReceived: false,
        livePermissions: undefined,
        cachedPermissions: ["workspace.read"],
      }),
    ).toEqual({ source: "cached", permissions: ["workspace.read"] });
  });

  test("offline with no cache is unknown", () => {
    expect(
      resolveHostPermissionsLevel({
        handshakeReceived: false,
        livePermissions: undefined,
        cachedPermissions: undefined,
      }),
    ).toEqual({ source: "unknown", permissions: undefined });
  });

  test("a live handshake without permissions never falls back to an older cache", () => {
    expect(
      resolveHostPermissionsLevel({
        handshakeReceived: true,
        livePermissions: undefined,
        cachedPermissions: ["daemon.manage"],
      }),
    ).toEqual({ source: "live", permissions: undefined });
  });

  test("a live restricted grant is not upgraded by a broader cache", () => {
    expect(
      resolveHostPermissionsLevel({
        handshakeReceived: true,
        livePermissions: [],
        cachedPermissions: ["daemon.manage"],
      }).permissions,
    ).toEqual([]);
  });
});
