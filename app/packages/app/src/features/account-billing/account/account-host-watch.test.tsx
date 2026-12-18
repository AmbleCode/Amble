import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, expect, test, vi } from "vitest";
import type { AccountBridge } from "@/desktop/host";
import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import { AccountHostWatch } from "./account-host-watch";
import { clearAccountPairings } from "./pairing-lifecycle";

const fixture = vi.hoisted(() => ({
  show: vi.fn(),
  notify: vi.fn(async () => {}),
  pair: vi.fn(async () => {}),
  announce: vi.fn(),
  selectedByAccount: {} as Record<string, string[]>,
}));
vi.mock("@/contexts/toast-api-context", () => {
  const toastMock = { useToast: () => ({ show: fixture.show }) };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => [] }));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
}));
vi.mock("@/utils/os-notifications", () => ({ sendOsNotification: fixture.notify }));
vi.mock("./runtime", () => ({ getAccountBridge: vi.fn() }));
vi.mock("./pair-account-host", () => ({ pairAccountHostOffer: fixture.pair }));
vi.mock("./host-pairing-selection", () => ({
  useAccountHostPairingSelection: (userId: string | null) => ({
    selected: new Set(userId ? (fixture.selectedByAccount[userId] ?? []) : []),
  }),
  useAccountHostPairingStore: {
    getState: () => ({ selectedByAccount: fixture.selectedByAccount }),
  },
}));
vi.mock("./host-join-announcements", () => ({
  useAccountHostAnnouncementsHydrated: () => true,
  useAccountHostAnnouncementStore: {
    getState: () => ({ announcedByAccount: {}, announce: fixture.announce }),
  },
}));

const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
function accountBridge(
  directory: NonNullable<AccountBridge["directory"]>,
  request: AccountBridge["request"],
): AccountBridge {
  return { directory, request };
}
const directoryStatus = (userId: string, serverId: string): HostDirectoryStatus => ({
  phase: "available",
  userId,
  code: null,
  entries: [
    {
      offer: {
        serverId,
        daemonPublicKeyB64: "A".repeat(43) + "=",
        relayEndpoint: "relay.example.test:443",
        relayUseTls: true,
      },
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
  ],
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  fixture.selectedByAccount = {};
});

test("foreground refresh remains immediate without overlapping directory reads or repeated pairing", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  fixture.selectedByAccount = { [userA]: ["new-host"] };
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(dom.window.document.getElementById("root")!);
  let resolve!: (value: HostDirectoryStatus) => void;
  const pending = new Promise<HostDirectoryStatus>((done) => {
    resolve = done;
  });
  const directory = vi.fn(() => pending);
  const bridge = accountBridge(
    directory,
    vi.fn(async () => ({
      phase: "connected" as const,
      userId: userA,
      email: "a@example.test",
      code: null,
      message: "Signed in",
    })),
  );
  try {
    await act(async () => root.render(<AccountHostWatch bridge={bridge} />));
    expect(directory).toHaveBeenCalledOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    dom.window.dispatchEvent(new dom.window.Event("focus"));
    expect(directory).toHaveBeenCalledOnce();
    await act(async () => {
      resolve(directoryStatus(userA, "new-host"));
    });
    expect(fixture.pair).toHaveBeenCalledOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
      dom.window.dispatchEvent(new dom.window.Event("focus"));
    });
    expect(directory).toHaveBeenCalledTimes(2);
    expect(fixture.pair).toHaveBeenCalledOnce();
    await act(async () => root.unmount());
    await vi.advanceTimersByTimeAsync(20_000);
    dom.window.dispatchEvent(new dom.window.Event("focus"));
    expect(directory).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});

test("a late directory response cannot announce or pair the previous account's host", async () => {
  fixture.selectedByAccount = { [userA]: ["old-host"], [userB]: ["new-host"] };
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(dom.window.document.getElementById("root")!);
  try {
    let resolveOld!: (value: HostDirectoryStatus) => void;
    const oldRead = new Promise<HostDirectoryStatus>((resolve) => {
      resolveOld = resolve;
    });
    const oldDirectory = vi.fn(() => oldRead);
    const currentAccount = vi.fn(async () => ({
      phase: "connected" as const,
      userId: userB,
      email: "b@example.test",
      code: null,
      message: "Signed in",
    }));
    const oldBridge = accountBridge(oldDirectory, currentAccount);
    await act(async () => {
      root.render(<AccountHostWatch bridge={oldBridge} />);
    });
    expect(oldDirectory).toHaveBeenCalledOnce();
    await act(async () => {
      resolveOld(directoryStatus(userA, "old-host"));
    });
    expect(fixture.show).not.toHaveBeenCalled();
    expect(fixture.announce).not.toHaveBeenCalled();
    expect(fixture.pair).not.toHaveBeenCalled();

    const newBridge = accountBridge(
      vi.fn(async () => directoryStatus(userB, "new-host")),
      currentAccount,
    );
    await act(async () => {
      root.render(<AccountHostWatch bridge={newBridge} />);
    });
    expect(fixture.announce).toHaveBeenCalledWith(userB, expect.any(String));
    expect(fixture.pair).toHaveBeenCalledWith(expect.objectContaining({ serverId: "new-host" }));
    expect(fixture.pair).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});

test("same-account logout and login between polls re-pairs retained computer selections", async () => {
  fixture.selectedByAccount = { [userA]: ["selected-host"] };
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(dom.window.document.getElementById("root")!);
  const bridge = accountBridge(
    vi.fn(async () => directoryStatus(userA, "selected-host")),
    vi.fn(async () => ({
      phase: "connected" as const,
      userId: userA,
      email: null,
      code: null,
      message: "Signed in",
    })),
  );
  try {
    await act(async () => root.render(<AccountHostWatch bridge={bridge} />));
    expect(fixture.pair).toHaveBeenCalledOnce();
    await act(async () => {
      await clearAccountPairings();
      dom.window.dispatchEvent(new dom.window.Event("focus"));
    });
    expect(fixture.selectedByAccount[userA]).toEqual(["selected-host"]);
    expect(fixture.pair).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});

async function mountWatch(directory: ReturnType<typeof vi.fn>) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(dom.window.document.getElementById("root")!);
  const bridge = accountBridge(
    directory as NonNullable<AccountBridge["directory"]>,
    vi.fn(async () => ({
      phase: "connected" as const,
      userId: userA,
      email: "a@example.test",
      code: null,
      message: "Signed in",
    })),
  );
  await act(async () => root.render(<AccountHostWatch bridge={bridge} />));
  return { dom, root };
}
const emptyDirectory = (): HostDirectoryStatus => ({
  phase: "available",
  userId: userA,
  code: null,
  entries: [],
});

test("with nothing to find the background watch backs off to one minute after its first re-check, and focus still reads at once", async () => {
  const directory = vi.fn(async () => emptyDirectory());
  const { dom, root } = await mountWatch(directory);
  try {
    expect(directory).toHaveBeenCalledTimes(1);
    // The next timer is armed as the first read starts, so one re-check follows at the old cadence.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(directory).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000 - 1);
    });
    expect(directory).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(directory).toHaveBeenCalledTimes(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
      dom.window.dispatchEvent(new dom.window.Event("focus"));
    });
    expect(directory).toHaveBeenCalledTimes(4);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});

test("a selected computer that has not appeared yet is watched every minute, not every five seconds", async () => {
  fixture.selectedByAccount = { [userA]: ["offline-host"] };
  const directory = vi.fn(async () => emptyDirectory());
  const { dom, root } = await mountWatch(directory);
  try {
    expect(directory).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(directory).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(59_999);
    });
    expect(directory).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(directory).toHaveBeenCalledTimes(3);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});

test("a join being announced keeps the original five-second cadence until it is handled", async () => {
  const directory = vi.fn(async () => directoryStatus(userA, "new-host"));
  const { dom, root } = await mountWatch(directory);
  try {
    expect(directory).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(directory).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});

test("a join that never clears settles to one read a minute after a short fast burst", async () => {
  // The announcement mock never records anything, so every read still sees an unannounced computer.
  const directory = vi.fn(async () => directoryStatus(userA, "new-host"));
  const { dom, root } = await mountWatch(directory);
  try {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    const afterBurst = directory.mock.calls.length;
    expect(afterBurst).toBeLessThanOrEqual(8);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(54_000);
    });
    expect(directory.mock.calls.length).toBe(afterBurst);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(directory.mock.calls.length).toBe(afterBurst + 1);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});

test("a directory read that fails is retried after a minute, not every five seconds", async () => {
  const directory = vi.fn(async () => {
    throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
  });
  const { dom, root } = await mountWatch(directory);
  try {
    expect(directory).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(directory).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(59_999);
    });
    expect(directory).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(directory).toHaveBeenCalledTimes(3);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});
