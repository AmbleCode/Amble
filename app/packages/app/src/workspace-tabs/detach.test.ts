import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  openDetachedWorkspaceTab,
  receiveDetachedWorkspaceTab,
  reattachWorkspaceTabs,
  receiveReattachedWorkspaceTabs,
} from "./detach";
import {
  getRemoteDesktopHandoff,
  setRemoteDesktopHandoff,
} from "@/features/remote-desktop/whole-desktop/handoff";

const fixture = vi.hoisted(() => ({
  browser: null as Record<string, unknown> | null,
  open: vi.fn<(...args: unknown[]) => Promise<void>>(),
  composerDrafts: {} as Record<string, unknown>,
  reattach: vi.fn<(...args: unknown[]) => Promise<void>>(),
  returned: [] as unknown[],
  cancel: vi.fn<(...args: unknown[]) => Promise<void>>(),
  complete: vi.fn<(...args: unknown[]) => Promise<void>>(),
  flush: vi.fn<() => Promise<void>>(),
  browserHydrated: true,
  finishHydration: null as (() => void) | null,
  received: null as unknown,
  layouts: {} as Record<string, object>,
  receipts: false,
  onReceipt: null as ((payload: unknown) => void) | null,
  transfer: vi.fn<(...args: unknown[]) => Promise<void>>(),
}));
vi.mock("@/desktop/host", () => ({
  isElectronRuntime: () => false,
  getInstalledDesktopAppVersion: () => null,
  getDesktopWindowChromeMode: () => null,
  getDesktopHost: () => ({
    events: {
      on: (_name: string, listener: (payload: unknown) => void) => {
        fixture.onReceipt = listener;
        return () => {
          fixture.onReceipt = null;
        };
      },
    },
    window: {
      transferTabs: fixture.transfer,
      ...(fixture.receipts
        ? {
            acknowledgeTabs: async (value: unknown) => {
              fixture.onReceipt?.(value);
            },
          }
        : {}),
      openDetachedTab: fixture.open,
      reattachTabs: fixture.reattach,
      cancelDetachedTab: fixture.cancel,
      completeDetachedTab: fixture.complete,
    },
  }),
}));
vi.mock("@/stores/draft-store", async () => ({
  flushDraftStorePersistence: fixture.flush,
  DraftRecordSchema: (await import("@/stores/draft-store/state")).DraftRecordSchema,
  mergeHandoffDraftRecord: (await import("@/stores/draft-store/handoff")).mergeHandoffDraftRecord,
  useDraftStore: {
    getState: () => ({ drafts: fixture.composerDrafts }),
    setState: (
      update: (state: { drafts: Record<string, unknown> }) => { drafts: Record<string, unknown> },
    ) => {
      fixture.composerDrafts = update({ drafts: fixture.composerDrafts }).drafts;
    },
  },
}));
vi.mock("@/desktop/browser/store", () => ({
  useBrowserStore: {
    getState: () => ({ browsersById: fixture.browser ? { browser: fixture.browser } : {} }),
    setState: (
      update: (state: { browsersById: Record<string, unknown> }) => {
        browsersById: Record<string, unknown>;
      },
    ) => {
      fixture.browser =
        (update({ browsersById: {} }).browsersById.browser as
          | Record<string, unknown>
          | undefined) ?? null;
    },
    persist: {
      hasHydrated: () => fixture.browserHydrated,
      onFinishHydration: (callback: () => void) => {
        fixture.finishHydration = callback;
        return () => {
          fixture.finishHydration = null;
        };
      },
    },
  },
}));
vi.mock("@/stores/workspace-layout-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/workspace-layout-store")>()),
  useWorkspaceLayoutStore: {
    getState: () => ({
      layoutByWorkspace: fixture.layouts,
      acceptReattachedTabs: (_key: string, entries: unknown[]) => {
        fixture.returned = entries;
      },
      acceptDetachedTab: (key: string, tab: unknown) => {
        fixture.received = tab;
        fixture.layouts[key] = {};
      },
    }),
  },
}));

const channels = new Set<FakeChannel>();
class FakeChannel {
  send = this.postMessage.bind(this);
  private listener: ((event: { data: unknown }) => void) | null = null;
  constructor(readonly name: string) {
    channels.add(this);
  }
  addEventListener(_event: string, listener: (event: { data: unknown }) => void) {
    this.listener = listener;
  }
  removeEventListener() {
    this.listener = null;
  }
  postMessage(data: unknown) {
    for (const channel of channels) {
      if (channel !== this && channel.name === this.name) channel.listener?.({ data });
    }
  }
  close() {
    channels.delete(this);
  }
}
const values = new Map<string, string>();

beforeEach(() => {
  setRemoteDesktopHandoff("server-1", "remote-desktop", null);
  values.clear();
  channels.clear();
  fixture.browser = null;
  fixture.composerDrafts = {};
  fixture.browserHydrated = true;
  fixture.finishHydration = null;
  fixture.received = null;
  fixture.layouts = {};
  fixture.receipts = false;
  fixture.onReceipt = null;
  fixture.transfer.mockReset();
  fixture.open.mockReset();
  fixture.reattach.mockReset();
  fixture.returned = [];
  fixture.cancel.mockReset().mockResolvedValue(undefined);
  fixture.complete.mockReset().mockResolvedValue(undefined);
  fixture.flush.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  vi.stubGlobal("localStorage", {
    setItem: (key: string, value: string) => values.set(key, value),
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

const remoteTab = {
  tabId: "remote-desktop",
  target: { kind: "remote_desktop" } as const,
  createdAt: 42,
};

it("keeps a native preview in its owning window and preserves the source", async () => {
  const removeSource = vi.fn();
  const restoreSource = vi.fn();
  await expect(
    openDetachedWorkspaceTab({
      serverId: "server-1",
      workspaceId: "workspace-1",
      tab: {
        tabId: "native_preview_screen-1",
        target: { kind: "native_preview", previewId: "screen-1" },
        createdAt: 42,
      },
      fileDraft: null,
      removeSource,
      restoreSource,
    }),
  ).rejects.toThrow("Native preview tabs cannot be transferred");
  expect(fixture.open).not.toHaveBeenCalled();
  expect(removeSource).not.toHaveBeenCalled();
  expect(restoreSource).not.toHaveBeenCalled();
  expect(values.size).toBe(0);
});

it("removes the source before connecting a live tab and commits after destination acceptance", async () => {
  const order: string[] = [];
  fixture.open.mockImplementation(async (value) => {
    order.push("open");
    const token = (value as { token: string }).token;
    const recipient = new FakeChannel("amble.detached-tab.v1");
    recipient.send({ type: "accepted", token });
    recipient.close();
  });
  await openDetachedWorkspaceTab({
    serverId: "server-1",
    workspaceId: "workspace-1",
    tab: remoteTab,
    fileDraft: null,
    removeSource: () => order.push("remove"),
    restoreSource: () => order.push("restore"),
  });
  expect(order).toEqual(["remove", "open"]);
  expect(fixture.complete).toHaveBeenCalledOnce();
  expect(fixture.cancel).not.toHaveBeenCalled();
  expect(values.size).toBe(0);
});

it("carries the exact selected display to the detached viewer", async () => {
  setRemoteDesktopHandoff("server-1", "remote-desktop", { kind: "desktop", screenId: "screen-2" });
  fixture.open.mockImplementation(async (value) => {
    const token = (value as { token: string }).token;
    const transfer = JSON.parse(values.get(`amble.detached-tab.v1:${token}`)!);
    expect(transfer.remoteDesktop).toEqual({ kind: "desktop", screenId: "screen-2" });
    const recipient = new FakeChannel("amble.detached-tab.v1");
    recipient.send({ type: "accepted", token });
    recipient.close();
  });
  await openDetachedWorkspaceTab({
    serverId: "server-1",
    workspaceId: "workspace-1",
    tab: remoteTab,
    fileDraft: null,
    removeSource: () => {},
    restoreSource: () => {},
  });
  expect(getRemoteDesktopHandoff("server-1", "remote-desktop")).toBeUndefined();
});

it("carries a saved gateway choice through the same one-time handoff", async () => {
  setRemoteDesktopHandoff("server-1", "remote-desktop", { kind: "legacy" });
  fixture.open.mockImplementation(async (value) => {
    const token = (value as { token: string }).token;
    const transfer = JSON.parse(values.get(`amble.detached-tab.v1:${token}`)!);
    expect(transfer.remoteDesktop).toEqual({ kind: "legacy" });
    const recipient = new FakeChannel("amble.detached-tab.v1");
    recipient.send({ type: "accepted", token });
    recipient.close();
  });
  await openDetachedWorkspaceTab({
    serverId: "server-1",
    workspaceId: "workspace-1",
    tab: remoteTab,
    fileDraft: null,
    removeSource: () => {},
    restoreSource: () => {},
  });
});

it("restores the selected display before mounting a received desktop tab", async () => {
  const token = "123e4567-e89b-42d3-a456-426614174001";
  values.set(
    `amble.detached-tab.v1:${token}`,
    JSON.stringify({
      serverId: "server-1",
      workspaceId: "workspace-1",
      tab: remoteTab,
      browser: null,
      fileDraft: null,
      remoteDesktop: { kind: "desktop", screenId: "screen-2" },
    }),
  );
  expect(
    await receiveDetachedWorkspaceTab({ token, serverId: "server-1", workspaceId: "workspace-1" }),
  ).toBe("restored");
  expect(getRemoteDesktopHandoff("server-1", "remote-desktop")).toEqual({
    kind: "desktop",
    screenId: "screen-2",
  });
});

it("restores the source and cancels the destination when opening fails", async () => {
  const order: string[] = [];
  fixture.open.mockRejectedValue(new Error("window failed"));
  await expect(
    openDetachedWorkspaceTab({
      serverId: "server-1",
      workspaceId: "workspace-1",
      tab: remoteTab,
      fileDraft: null,
      removeSource: () => order.push("remove"),
      restoreSource: () => order.push("restore"),
    }),
  ).rejects.toThrow("window failed");
  expect(order).toEqual(["remove", "restore"]);
  expect(fixture.cancel).toHaveBeenCalledOnce();
  expect(values.size).toBe(0);
});

it("rebinds a private app preview before unmounting its original tab", async () => {
  fixture.browser = {
    browserId: "browser",
    url: "http://127.0.0.1:1234",
    title: "Preview",
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
    faviconUrl: null,
    lastError: null,
    viewport: { mode: "responsive" },
    profilePartition: "amble-private-viewer",
    createdAt: 42,
  };
  const order: string[] = [];
  fixture.open.mockImplementation(async (value) => {
    order.push("open");
    expect(value).toMatchObject({ privateBrowserId: "browser" });
    const recipient = new FakeChannel("amble.detached-tab.v1");
    recipient.send({ type: "accepted", token: (value as { token: string }).token });
    recipient.close();
  });
  await openDetachedWorkspaceTab({
    serverId: "server-1",
    workspaceId: "workspace-1",
    tab: { tabId: "browser", target: { kind: "browser", browserId: "browser" }, createdAt: 42 },
    fileDraft: null,
    removeSource: () => order.push("remove"),
    restoreSource: () => order.push("restore"),
  });
  expect(order).toEqual(["open", "remove"]);
});

it("checkpoints a composer draft before opening its new renderer", async () => {
  const order: string[] = [];
  fixture.flush.mockImplementation(async () => {
    order.push("flush");
  });
  fixture.open.mockImplementation(async (value) => {
    order.push("open");
    const recipient = new FakeChannel("amble.detached-tab.v1");
    recipient.send({ type: "accepted", token: (value as { token: string }).token });
    recipient.close();
  });
  await openDetachedWorkspaceTab({
    serverId: "server-1",
    workspaceId: "workspace-1",
    tab: { tabId: "draft-1", target: { kind: "draft", draftId: "draft-1" }, createdAt: 42 },
    fileDraft: null,
    removeSource: () => order.push("remove"),
    restoreSource: () => order.push("restore"),
  });
  expect(order).toEqual(["remove", "flush", "open"]);
});

it("waits for browser store hydration before restoring a moved browser tab", async () => {
  fixture.browserHydrated = false;
  const browser = {
    browserId: "browser",
    url: "https://example.test/",
    title: "Example",
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
    faviconUrl: null,
    lastError: null,
    viewport: { mode: "responsive" },
    createdAt: 42,
  };
  const token = "123e4567-e89b-42d3-a456-426614174000";
  values.set(
    `amble.detached-tab.v1:${token}`,
    JSON.stringify({
      serverId: "server-1",
      workspaceId: "workspace-1",
      tab: { tabId: "browser", target: { kind: "browser", browserId: "browser" }, createdAt: 42 },
      browser,
      fileDraft: null,
    }),
  );
  const restoring = receiveDetachedWorkspaceTab({
    token,
    serverId: "server-1",
    workspaceId: "workspace-1",
  });
  expect(fixture.received).toBeNull();
  expect(fixture.finishHydration).toBeTypeOf("function");
  fixture.browserHydrated = true;
  fixture.finishHydration?.();
  expect(await restoring).toBe("restored");
  expect(fixture.received).toMatchObject({ tabId: "browser" });
  expect(fixture.browser).toMatchObject(browser);
  expect(values.size).toBe(0);
});

it("returns the entire current tab list, preserving drafts and added tabs", async () => {
  const removed: string[] = [];
  fixture.reattach.mockImplementation(async (value) => {
    const { token, route, privateBrowserIds } = value as {
      token: string;
      route: string;
      privateBrowserIds: string[];
    };
    expect(route).toBe("/h/server-1/workspace/workspace-1");
    expect(privateBrowserIds).toEqual([]);
    await receiveReattachedWorkspaceTabs({
      token,
      serverId: "server-1",
      workspaceId: "workspace-1",
    });
  });
  const tabs = [
    remoteTab,
    {
      tabId: "added-terminal",
      target: { kind: "terminal", terminalId: "terminal-1" } as const,
      createdAt: 43,
      state: { title: "My shell" },
    },
  ];
  await reattachWorkspaceTabs({
    serverId: "server-1",
    workspaceId: "workspace-1",
    panels: tabs.map((tab) => ({
      tab,
      fileDraft: null,
      removeSource: () => {
        removed.push(tab.tabId);
      },
      restoreSource: () => {
        throw new Error("unexpected rollback");
      },
    })),
  });
  expect(fixture.returned).toEqual(tabs.map((tab) => ({ tab })));
  expect(removed).toEqual(tabs.map((tab) => tab.tabId));
  expect(fixture.flush).toHaveBeenCalledOnce();
  expect(fixture.complete).toHaveBeenCalledOnce();
  expect(channels.size).toBe(0);
  expect(values.size).toBe(0);
});

it("retains source panels when their original window is unavailable", async () => {
  const removeSource = vi.fn();
  fixture.reattach.mockRejectedValue(new Error("original closed"));
  await expect(
    reattachWorkspaceTabs({
      serverId: "server-1",
      workspaceId: "workspace-1",
      panels: [{ tab: remoteTab, fileDraft: null, removeSource, restoreSource: vi.fn() }],
    }),
  ).rejects.toThrow("original closed");
  expect(removeSource).not.toHaveBeenCalled();
  expect(fixture.cancel).toHaveBeenCalledOnce();
  expect(channels.size).toBe(0);
});

it("uses the authenticated window receipt for an existing-window transfer", async () => {
  fixture.receipts = true;
  const removed = vi.fn();
  fixture.transfer.mockImplementation(async (value) => {
    await receiveReattachedWorkspaceTabs({
      token: (value as { token: string }).token,
      serverId: "server-1",
      workspaceId: "workspace-1",
      paneId: "target",
      index: 2,
    });
  });
  await reattachWorkspaceTabs({
    serverId: "server-1",
    workspaceId: "workspace-1",
    destinationToken: "drop-token",
    panels: [{ tab: remoteTab, fileDraft: null, removeSource: removed, restoreSource: vi.fn() }],
  });
  expect(fixture.transfer).toHaveBeenCalledWith({
    route: "/h/server-1/workspace/workspace-1",
    token: "drop-token",
    privateBrowserIds: [],
  });
  expect(fixture.reattach).not.toHaveBeenCalled();
  expect(fixture.returned).toEqual([{ tab: remoteTab, paneId: "target", index: 2 }]);
  expect(removed).toHaveBeenCalledOnce();
  expect(fixture.onReceipt).toBeNull();
});

it("restores each removed source panel after a rejected return", async () => {
  const removeSource = vi.fn();
  const restoreSource = vi.fn();
  fixture.reattach.mockImplementation(async (value) => {
    const recipient = new FakeChannel("amble.detached-tab.v1");
    const reply = recipient.postMessage.bind(recipient);
    reply({ type: "rejected", token: (value as { token: string }).token });
    recipient.close();
  });
  await expect(
    reattachWorkspaceTabs({
      serverId: "server-1",
      workspaceId: "workspace-1",
      panels: [{ tab: remoteTab, fileDraft: null, removeSource, restoreSource }],
    }),
  ).rejects.toThrow("could not restore");
  expect(removeSource).toHaveBeenCalledOnce();
  expect(restoreSource).toHaveBeenCalledOnce();
  expect(fixture.complete).not.toHaveBeenCalled();
});

it("refuses a return for another host or workspace before touching resources", async () => {
  const token = "return";
  values.set(
    `amble.detached-tab.v1:${token}`,
    JSON.stringify({
      transfers: [
        {
          serverId: "server-2",
          workspaceId: "workspace-1",
          tab: remoteTab,
          browser: null,
          fileDraft: null,
        },
      ],
    }),
  );
  await expect(
    receiveReattachedWorkspaceTabs({ token, serverId: "server-1", workspaceId: "workspace-1" }),
  ).rejects.toThrow("Invalid panel return scope");
  expect(fixture.returned).toEqual([]);
});

it("keeps all panels in place when a native preview cannot be transferred", async () => {
  const removeSource = vi.fn();
  await expect(
    reattachWorkspaceTabs({
      serverId: "server-1",
      workspaceId: "workspace-1",
      panels: [
        {
          tab: {
            tabId: "native",
            target: { kind: "native_preview", previewId: "preview" },
            createdAt: 1,
          },
          fileDraft: null,
          removeSource,
          restoreSource: vi.fn(),
        },
      ],
    }),
  ).rejects.toThrow("Native preview");
  expect(removeSource).not.toHaveBeenCalled();
  expect(fixture.reattach).not.toHaveBeenCalled();
});

it("refreshes the receiving composer's in-memory draft as part of its panel handoff", async () => {
  const token = "draft-return";
  const incoming = {
    input: { text: "Keep this unsent draft", attachments: [] },
    lifecycle: "active",
    updatedAt: 10,
    version: 2,
  };
  const unrelated = {
    input: { text: "Other work", attachments: [] },
    lifecycle: "active",
    updatedAt: 20,
    version: 1,
  };
  fixture.composerDrafts = { other: unrelated };
  values.set(
    `amble.detached-tab.v1:${token}`,
    JSON.stringify({
      transfers: [
        {
          serverId: "server-1",
          workspaceId: "workspace-1",
          tab: { tabId: "draft-tab", target: { kind: "draft", draftId: "draft-1" }, createdAt: 42 },
          browser: null,
          fileDraft: null,
          composerDraft: incoming,
        },
      ],
    }),
  );
  await receiveReattachedWorkspaceTabs({ token, serverId: "server-1", workspaceId: "workspace-1" });
  expect(fixture.composerDrafts).toEqual({ other: unrelated, "draft:server-1:draft-1": incoming });
});

it("refuses a late receiver commit after the source cancels a return", async () => {
  const token = "cancelled-return";
  const key = `amble.detached-tab.v1:${token}`;
  values.set(
    key,
    JSON.stringify({
      transfers: [
        {
          serverId: "server-1",
          workspaceId: "workspace-1",
          tab: remoteTab,
          browser: null,
          fileDraft: null,
        },
      ],
    }),
  );
  const receiving = receiveReattachedWorkspaceTabs({
    token,
    serverId: "server-1",
    workspaceId: "workspace-1",
  });
  values.delete(key);
  await expect(receiving).rejects.toThrow("cancelled");
  expect(fixture.returned).toEqual([]);
});

it("rolls a timed-out return back and closes its channel", async () => {
  vi.useFakeTimers();
  const removeSource = vi.fn();
  const restoreSource = vi.fn();
  fixture.reattach.mockResolvedValue(undefined);
  try {
    const returning = reattachWorkspaceTabs({
      serverId: "server-1",
      workspaceId: "workspace-1",
      panels: [{ tab: remoteTab, fileDraft: null, removeSource, restoreSource }],
    });
    const rejection = expect(returning).rejects.toThrow("did not restore");
    await vi.advanceTimersByTimeAsync(60_000);
    await rejection;
    expect(removeSource).toHaveBeenCalledOnce();
    expect(restoreSource).toHaveBeenCalledOnce();
    expect(channels.size).toBe(0);
    expect(values.size).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
