import { beforeEach, expect, it, vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { registerDetachedPanels } from "./index.js";

const route = "/h/server/workspace/workspace";
const token = "123e4567-e89b-42d3-a456-426614174000";
const returnToken = "123e4567-e89b-42d3-a456-426614174001";
function windowFixture(id: number) {
  const listeners = new Map<string, () => void>();
  let destroyed = false;
  return {
    webContents: { id, send: vi.fn() },
    on: (name: string, listener: () => void) => {
      listeners.set(name, listener);
    },
    isDestroyed: () => destroyed,
    getNormalBounds: () => ({ x: 10, y: 20, width: 800, height: 600 }),
    close: () => listeners.get("close")?.(),
    destroy: vi.fn(() => {
      destroyed = true;
      listeners.get("closed")?.();
    }),
    show: vi.fn(),
    focus: vi.fn(),
  };
}
let main: ReturnType<typeof windowFixture>;
let child: ReturnType<typeof windowFixture>;
let handlers: Map<string, (event: IpcMainInvokeEvent, value: unknown) => unknown>;
let trusted: boolean;
let move: ReturnType<typeof vi.fn>;
let create: ReturnType<typeof vi.fn>;
function invoke(action: string, id: number, value: unknown) {
  return handlers.get(`paseo:window:${action}`)!({ sender: { id } } as IpcMainInvokeEvent, value);
}
beforeEach(() => {
  main = windowFixture(1);
  child = windowFixture(2);
  handlers = new Map();
  trusted = true;
  move = vi.fn(() => vi.fn());
  create = vi.fn(async (options) => {
    options.onCreated(2);
    return child as unknown as BrowserWindow;
  });
  registerDetachedPanels({
    handle: (name, listener) => {
      handlers.set(name, listener);
    },
    requireAppRequest: () => {
      if (!trusted) throw new Error("denied");
    },
    getWindow: (id) => ({ 1: main, 2: child })[id] as unknown as BrowserWindow | null,
    createWindow: create,
    movePrivateViewer: move,
  });
});
async function detach() {
  await invoke("detachTab", 1, { route, token });
  invoke("completeDetach", 1, token);
}
it("reattaches to the recorded original window without creating another window", async () => {
  await detach();
  invoke("reattachTabs", 2, { route, token: returnToken, privateBrowserIds: [] });
  expect(create).toHaveBeenCalledOnce();
  expect(main.webContents.send).toHaveBeenCalledWith("paseo:event:workspace-tabs-reattach", {
    route,
    token: returnToken,
  });
  expect(main.focus).toHaveBeenCalledOnce();
  invoke("completeDetach", 2, returnToken);
  expect(main.destroy).not.toHaveBeenCalled();
  expect(child.destroy).not.toHaveBeenCalled();
});
it("checks caller authority before parsing or moving panels", () => {
  trusted = false;
  expect(() => invoke("reattachTabs", 2, null)).toThrow("denied");
  expect(create).not.toHaveBeenCalled();
  expect(move).not.toHaveBeenCalled();
});
it("reports live detached tokens and retires closed windows for restart recovery", async () => {
  expect(invoke("activeDetachedTabs", 1, undefined)).toEqual([]);
  await detach();
  expect(invoke("activeDetachedTabs", 1, undefined)).toEqual([token]);
  main.destroy();
  expect(invoke("activeDetachedTabs", 2, undefined)).toEqual([token]);
  child.destroy();
  expect(invoke("activeDetachedTabs", 1, undefined)).toEqual([]);
});
it("denies untrusted detached-recovery queries", () => {
  trusted = false;
  expect(() => invoke("activeDetachedTabs", 1, undefined)).toThrow("denied");
});
it("denies non-detached callers, foreign workspaces and malformed preview ids", async () => {
  await detach();
  for (const [id, value] of [
    [1, { route, token: returnToken }],
    [2, { route: "/h/other/workspace/workspace", token: returnToken }],
    [2, { route, token: returnToken, privateBrowserIds: [7] }],
    [2, { route, token: returnToken, privateBrowserIds: ["a", "a"] }],
  ] as const)
    expect(() => invoke("reattachTabs", id, value)).toThrow("PREVIEW_IPC_DENIED");
  expect(main.webContents.send).not.toHaveBeenCalled();
});
it("keeps a detached window intact when its original window has closed", async () => {
  await detach();
  main.destroy();
  expect(() => invoke("reattachTabs", 2, { route, token: returnToken })).toThrow("original window");
  expect(child.destroy).not.toHaveBeenCalled();
});
it("rolls private viewer ownership back without destroying the main window", async () => {
  await detach();
  const undo = vi.fn();
  move.mockReturnValue(undo);
  invoke("reattachTabs", 2, { route, token: returnToken, privateBrowserIds: ["preview"] });
  expect(move).toHaveBeenCalledWith(2, main.webContents, "preview");
  invoke("cancelDetach", 1, returnToken);
  expect(undo).not.toHaveBeenCalled();
  invoke("cancelDetach", 2, returnToken);
  expect(undo).toHaveBeenCalledOnce();
  expect(main.destroy).not.toHaveBeenCalled();
});
it.each(["source", "destination"] as const)(
  "rolls pending private ownership back before the %s window closes",
  async (closing) => {
    await detach();
    const undo = vi.fn();
    move.mockReturnValue(undo);
    invoke("reattachTabs", 2, { route, token: returnToken, privateBrowserIds: ["preview"] });
    (closing === "source" ? child : main).close();
    expect(undo).toHaveBeenCalledOnce();
    expect(main.destroy).not.toHaveBeenCalled();
    expect(child.destroy).not.toHaveBeenCalled();
    expect(() => invoke("completeDetach", 2, returnToken)).toThrow("PREVIEW_IPC_DENIED");
    invoke("cancelDetach", 2, returnToken);
    expect(undo).toHaveBeenCalledOnce();
  },
);
it("undoes a partial private viewer move before any destination notification", async () => {
  await detach();
  const undo = vi.fn();
  move.mockReturnValueOnce(undo).mockReturnValueOnce(null);
  expect(() =>
    invoke("reattachTabs", 2, { route, token: returnToken, privateBrowserIds: ["a", "b"] }),
  ).toThrow("unavailable");
  expect(undo).toHaveBeenCalledOnce();
  expect(main.webContents.send).not.toHaveBeenCalled();
});
it("rejects duplicate returns and foreign completion tokens", async () => {
  await detach();
  invoke("reattachTabs", 2, { route, token: returnToken });
  expect(() => invoke("reattachTabs", 2, { route, token })).toThrow("already in progress");
  expect(() => invoke("completeDetach", 1, returnToken)).toThrow("PREVIEW_IPC_DENIED");
});
it("cleans up and rolls back a failed initial detach", async () => {
  const undo = vi.fn();
  move.mockReturnValue(undo);
  create.mockImplementation(async (options) => {
    options.onCreated(2);
    throw new Error("load failed");
  });
  await expect(
    invoke("detachTab", 1, { route, token, privateBrowserId: "preview" }),
  ).rejects.toThrow("load failed");
  expect(undo).toHaveBeenCalledOnce();
  expect(child.destroy).toHaveBeenCalledOnce();
});

it("moves tabs both ways only after the receiving window claims a drag", async () => {
  await detach();
  for (const [source, destination, dragToken] of [
    [1, 2, token],
    [2, 1, returnToken],
  ] as const) {
    invoke("prepareTabDrag", source, { route, token: dragToken });
    expect(() => invoke("transferTabs", source, { route, token: dragToken })).toThrow(
      "PREVIEW_IPC_DENIED",
    );
    invoke("dropTab", destination, { route, token: dragToken, paneId: "main", index: 1 });
    expect(invoke("endTabDrag", source, dragToken)).toBe(true);
    invoke("transferTabs", source, { route, token: dragToken });
    const target = destination === 1 ? main : child;
    expect(target.webContents.send).toHaveBeenCalledWith("paseo:event:workspace-tabs-reattach", {
      route,
      token: dragToken,
      paneId: "main",
      index: 1,
    });
    expect(() => invoke("acknowledgeTabs", source, { token: dragToken, accepted: true })).toThrow(
      "PREVIEW_IPC_DENIED",
    );
    invoke("acknowledgeTabs", destination, { token: dragToken, accepted: true });
    expect((source === 1 ? main : child).webContents.send).toHaveBeenCalledWith(
      "paseo:event:workspace-tabs-receipt",
      { token: dragToken, accepted: true },
    );
    invoke("completeDetach", source, dragToken);
  }
  expect(create).toHaveBeenCalledOnce();
});

it("denies foreign, expired, duplicate, same-window and malformed drops", async () => {
  await detach();
  invoke("prepareTabDrag", 1, { route, token });
  for (const [id, request] of [
    [1, { route, token, paneId: "main", index: 0 }],
    [2, { route: "/h/other/workspace/workspace", token, paneId: "main", index: 0 }],
    [2, { route, token: returnToken, paneId: "main", index: 0 }],
    [2, { route, token, paneId: "main", index: -1 }],
  ])
    expect(() => invoke("dropTab", id as number, request)).toThrow("PREVIEW_IPC_DENIED");
  invoke("dropTab", 2, { route, token, paneId: "main", index: 0 });
  expect(() => invoke("dropTab", 2, { route, token, paneId: "main", index: 0 })).toThrow(
    "PREVIEW_IPC_DENIED",
  );
});

it("replays an unreceived return when the original renderer finishes mounting", async () => {
  await detach();
  invoke("reattachTabs", 2, { route, token: returnToken });
  main.webContents.send.mockClear();
  invoke("tabTransfersReady", 2, undefined);
  expect(main.webContents.send).not.toHaveBeenCalled();
  invoke("tabTransfersReady", 1, undefined);
  expect(main.webContents.send).toHaveBeenCalledWith(
    "paseo:event:workspace-tabs-reattach",
    expect.objectContaining({ route, token: returnToken }),
  );
});

it("retires an unclaimed drag on cancellation or window closure", async () => {
  await detach();
  invoke("prepareTabDrag", 1, { route, token });
  expect(invoke("endTabDrag", 2, token)).toBe(false);
  expect(invoke("endTabDrag", 1, token)).toBe(false);
  expect(() => invoke("dropTab", 2, { route, token, paneId: "main", index: 0 })).toThrow(
    "PREVIEW_IPC_DENIED",
  );
  invoke("prepareTabDrag", 1, { route, token });
  main.close();
  expect(() => invoke("dropTab", 2, { route, token, paneId: "main", index: 0 })).toThrow(
    "PREVIEW_IPC_DENIED",
  );
});

it("checks authority before every drag and receipt operation", () => {
  trusted = false;
  for (const action of [
    "prepareTabDrag",
    "dropTab",
    "transferTabs",
    "endTabDrag",
    "acknowledgeTabs",
    "tabTransfersReady",
  ])
    expect(() => invoke(action, 1, null)).toThrow("denied");
  expect(move).not.toHaveBeenCalled();
});

it("rejects expired drag capabilities", async () => {
  await detach();
  vi.useFakeTimers();
  try {
    invoke("prepareTabDrag", 1, { route, token });
    vi.advanceTimersByTime(60_001);
    expect(() => invoke("dropTab", 2, { route, token, paneId: "main", index: 0 })).toThrow(
      "PREVIEW_IPC_DENIED",
    );
  } finally {
    vi.useRealTimers();
  }
});

it("rolls a dropped private preview back without closing either window", async () => {
  await detach();
  const undo = vi.fn();
  move.mockReturnValue(undo);
  invoke("prepareTabDrag", 1, { route, token });
  invoke("dropTab", 2, { route, token, paneId: "main", index: 0 });
  invoke("transferTabs", 1, { route, token, privateBrowserIds: ["preview"] });
  expect(move).toHaveBeenCalledWith(1, child.webContents, "preview");
  invoke("cancelDetach", 1, token);
  expect(undo).toHaveBeenCalledOnce();
  expect(main.destroy).not.toHaveBeenCalled();
  expect(child.destroy).not.toHaveBeenCalled();
});

const saved = { route, token, bounds: { x: 10, y: 20, width: 800, height: 600 } };
function register(remembered: { load: () => (typeof saved)[]; save: ReturnType<typeof vi.fn> }) {
  let quitting = false;
  const panels = registerDetachedPanels({
    handle: (name, listener) => {
      handlers.set(name, listener);
    },
    requireAppRequest: () => {},
    getWindow: (id) => ({ 1: main, 2: child })[id] as unknown as BrowserWindow | null,
    createWindow: create,
    movePrivateViewer: move,
    remembered,
    isQuitting: () => quitting,
  });
  return {
    panels,
    quit: () => {
      quitting = true;
    },
  };
}
it("saves a popped-out window, forgets it when closed, and keeps it through a quit", async () => {
  const save = vi.fn();
  const run = register({ load: () => [], save });
  await detach();
  expect(save).toHaveBeenLastCalledWith([saved]);
  run.quit();
  child.destroy();
  expect(save).toHaveBeenLastCalledWith([saved]);
});
it("forgets a popped-out window the person closes", async () => {
  const save = vi.fn();
  register({ load: () => [], save });
  await detach();
  child.destroy();
  expect(save).toHaveBeenLastCalledWith([]);
});
it("reopens saved windows and holds their tabs until they exist", async () => {
  const { panels } = register({ load: () => [saved], save: vi.fn() });
  expect(invoke("activeDetachedTabs", 1, undefined)).toEqual([token]);
  await panels.restore(main as unknown as BrowserWindow);
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      initialRoute: route,
      detachedTabToken: token,
      bounds: saved.bounds,
    }),
  );
  expect(invoke("activeDetachedTabs", 1, undefined)).toEqual([token]);
  expect(() => invoke("acknowledgeTabs", 2, { token, accepted: true })).not.toThrow();
  invoke("cancelDetach", 2, token);
  expect(child.destroy).toHaveBeenCalled();
});
