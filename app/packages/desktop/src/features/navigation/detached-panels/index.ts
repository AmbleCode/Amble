import type { BrowserWindow, IpcMainInvokeEvent, WebContents } from "electron";
import { readDetachedTabWindowRequest } from "../../../window/detached-tab-request.js";
import type { PoppedOutWindow, PoppedOutWindowStore } from "../background/popped-out-windows.js";

interface Dependencies {
  handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, value: unknown) => unknown,
  ) => void;
  requireAppRequest: (event: IpcMainInvokeEvent) => void;
  getWindow: (id: number) => BrowserWindow | null;
  createWindow: (options: {
    initialRoute: string;
    detachedTabToken: string;
    bounds?: PoppedOutWindow["bounds"];
    onCreated: (id: number) => void;
  }) => Promise<BrowserWindow>;
  movePrivateViewer: (
    sourceId: number,
    target: WebContents,
    browserId: string,
  ) => (() => void) | null;
  /** Where open windows are kept across restarts. */
  remembered?: PoppedOutWindowStore;
  isQuitting?: () => boolean;
}

export interface DetachedPanels {
  /** Reopens the windows that were open when Amble quit, as children of `origin`. */
  restore(origin: BrowserWindow): Promise<void>;
  /** Writes the open windows and their positions, for a quit that closes nothing. */
  remember(): void;
}

/** Main owns window ancestry; renderer input can never choose a return window. */
export function registerDetachedPanels(input: Dependencies): DetachedPanels {
  const origins = new Map<number, { window: BrowserWindow; route: string; token: string }>();
  const drags = new Map<
    string,
    {
      sourceId: number;
      route: string;
      expiresAt: number;
      target?: BrowserWindow;
      paneId?: string;
      index?: number;
    }
  >();
  const pending = new Map<
    string,
    {
      sourceId: number;
      target: BrowserWindow;
      destroyOnCancel: boolean;
      undo: Array<() => void>;
      route?: string;
      paneId?: string;
      index?: number;
    }
  >();
  // Windows from the last run. Until they exist again their tabs must not be taken back.
  const restoring = new Map(
    (input.remembered?.load() ?? []).map((entry) => [entry.token, entry] as const),
  );
  const restored = new Set<number>();
  const settled = new Set<number>();
  const remember = () => {
    if (!input.remembered) return;
    const open = [...origins].flatMap(([id, origin]) => {
      const window = settled.has(id) ? input.getWindow(id) : null;
      if (!window || window.isDestroyed()) return [];
      return [{ route: origin.route, token: origin.token, bounds: window.getNormalBounds() }];
    });
    try {
      input.remembered.save([...open, ...restoring.values()]);
    } catch {
      console.warn("AMBLE_POPPED_OUT_WINDOWS_NOT_SAVED");
    }
  };
  const settle = (id: number, window: BrowserWindow) => {
    settled.add(id);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // Windows closing for a quit must not empty the saved list.
        if (!input.isQuitting?.()) remember();
      }, 400);
    };
    window.on("move", later);
    window.on("resize", later);
    remember();
  };
  const rollback = (token: string) => {
    const transfer = pending.get(token);
    if (!transfer) return;
    pending.delete(token);
    drags.delete(token);
    for (let index = transfer.undo.length - 1; index >= 0; index -= 1) transfer.undo[index]();
    if (transfer.destroyOnCancel && !transfer.target.isDestroyed()) transfer.target.destroy();
  };
  const observedWindows = new WeakSet<BrowserWindow>();
  const observeWindow = (window: BrowserWindow) => {
    if (observedWindows.has(window)) return;
    observedWindows.add(window);
    const windowId = window.webContents.id;
    const retireTransfers = () => {
      for (const [token, waiting] of pending) {
        if (waiting.sourceId === windowId || waiting.target === window) rollback(token);
      }
      for (const [token, drag] of drags) {
        if (drag.sourceId === windowId || drag.target === window) drags.delete(token);
      }
    };
    window.on("close", retireTransfers);
    window.on("closed", () => {
      retireTransfers();
      origins.delete(windowId);
      restored.delete(windowId);
      // A window closed by Quit or an update is one to reopen.
      if (settled.delete(windowId) && !input.isQuitting?.()) remember();
    });
  };
  const handle = (
    channel: string,
    listener: (event: IpcMainInvokeEvent, value: unknown) => unknown,
  ) =>
    input.handle(channel, (event, value) => {
      input.requireAppRequest(event);
      return listener(event, value);
    });

  handle("paseo:window:detachTab", async (event, value) => {
    const request = readDetachedTabWindowRequest(value);
    if (!request) throw new Error("PREVIEW_IPC_DENIED: Invalid tab move request");
    if (pending.has(request.token) || drags.has(request.token))
      throw new Error("Tab move already in progress");
    const origin = origins.get(event.sender.id)?.window ?? input.getWindow(event.sender.id);
    if (!origin || origin.isDestroyed()) throw new Error("The original window is unavailable");
    observeWindow(origin);
    try {
      await input.createWindow({
        initialRoute: request.route,
        detachedTabToken: request.token,
        onCreated: (targetId) => {
          const target = input.getWindow(targetId);
          if (!target) throw new Error("The new window is unavailable");
          const transfer = {
            sourceId: event.sender.id,
            target,
            destroyOnCancel: true,
            undo: [] as Array<() => void>,
          };
          pending.set(request.token, transfer);
          if (request.privateBrowserId) {
            const undo = input.movePrivateViewer(
              event.sender.id,
              target.webContents,
              request.privateBrowserId,
            );
            if (!undo) throw new Error("Private app preview is unavailable");
            transfer.undo.push(undo);
          }
          origins.set(targetId, { window: origin, route: request.route, token: request.token });
          observeWindow(target);
        },
      });
    } catch (error) {
      rollback(request.token);
      throw error;
    }
  });

  handle("paseo:window:activeDetachedTabs", () => {
    const open = [...origins].filter(([id]) => {
      const window = input.getWindow(id);
      return window && !window.isDestroyed();
    });
    return [...restoring.keys(), ...open.map(([, origin]) => origin.token)];
  });

  handle("paseo:window:prepareTabDrag", (event, value) => {
    const request = readDetachedTabWindowRequest(value);
    const source = input.getWindow(event.sender.id);
    if (!request || drags.has(request.token) || pending.has(request.token))
      throw new Error("PREVIEW_IPC_DENIED: Invalid tab drag request");
    for (const [token, drag] of drags) {
      if (!pending.has(token) && (drag.expiresAt < Date.now() || drag.sourceId === event.sender.id))
        drags.delete(token);
    }
    if (
      !request ||
      !source ||
      source.isDestroyed() ||
      drags.has(request.token) ||
      pending.has(request.token) ||
      drags.size >= 256 ||
      (origins.has(event.sender.id) && origins.get(event.sender.id)?.route !== request.route)
    )
      throw new Error("PREVIEW_IPC_DENIED: Invalid tab drag request");
    observeWindow(source);
    drags.set(request.token, {
      sourceId: event.sender.id,
      route: request.route,
      expiresAt: Date.now() + 60_000,
    });
  });
  handle("paseo:window:dropTab", (event, value) => {
    const request = readDetachedTabWindowRequest(value);
    const drag = request && drags.get(request.token);
    const target = input.getWindow(event.sender.id);
    const { paneId, index } = (value ?? {}) as { paneId?: unknown; index?: unknown };
    if (
      !request ||
      !drag ||
      drag.expiresAt < Date.now() ||
      drag.route !== request.route ||
      drag.target ||
      drag.sourceId === event.sender.id ||
      !target ||
      target.isDestroyed() ||
      (origins.has(event.sender.id) && origins.get(event.sender.id)?.route !== request.route) ||
      typeof paneId !== "string" ||
      !paneId ||
      paneId.length > 256 ||
      !Number.isInteger(index) ||
      (index as number) < 0 ||
      (index as number) > 1024
    )
      throw new Error("PREVIEW_IPC_DENIED: Invalid tab drop request");
    drag.target = target;
    drag.paneId = paneId;
    drag.index = index as number;
    observeWindow(target);
    input.getWindow(drag.sourceId)?.webContents.send("paseo:event:workspace-tabs-drop", {
      token: request.token,
      route: request.route,
    });
  });
  handle("paseo:window:endTabDrag", (event, token) => {
    if (typeof token !== "string" || drags.get(token)?.sourceId !== event.sender.id) return false;
    if (drags.get(token)?.target) return true;
    drags.delete(token);
    return false;
  });

  const returnTabs = (event: IpcMainInvokeEvent, value: unknown, dropped: boolean) => {
    const request = readDetachedTabWindowRequest(value);
    const ids = (value as { privateBrowserIds?: unknown } | null)?.privateBrowserIds;
    const origin = origins.get(event.sender.id);
    const drag = request && drags.get(request.token);
    const target = dropped
      ? drag?.sourceId === event.sender.id && drag.route === request?.route
        ? drag.target
        : undefined
      : origin?.window;
    if (
      !request ||
      !target ||
      (dropped && drag && drag.expiresAt < Date.now()) ||
      (!dropped && origin?.route !== request.route) ||
      (ids !== undefined &&
        (!Array.isArray(ids) ||
          ids.length > 128 ||
          ids.some((id) => typeof id !== "string" || !id || id.length > 256) ||
          new Set(ids).size !== ids.length))
    ) {
      throw new Error("PREVIEW_IPC_DENIED: Invalid panel return request");
    }
    if (target.isDestroyed()) throw new Error("The original window is unavailable");
    if (
      pending.has(request.token) ||
      [...pending.values()].some((transfer) => transfer.sourceId === event.sender.id)
    ) {
      throw new Error("Tab move already in progress");
    }
    const transfer = {
      sourceId: event.sender.id,
      target,
      destroyOnCancel: false,
      undo: [] as Array<() => void>,
      route: request.route,
      ...(dropped ? { paneId: drag?.paneId, index: drag?.index } : {}),
    };
    pending.set(request.token, transfer);
    try {
      for (const id of (ids ?? []) as string[]) {
        const undo = input.movePrivateViewer(event.sender.id, target.webContents, id);
        if (!undo) throw new Error("Private app preview is unavailable");
        transfer.undo.push(undo);
      }
      target.webContents.send("paseo:event:workspace-tabs-reattach", {
        token: request.token,
        route: request.route,
        ...(dropped ? { paneId: drag?.paneId, index: drag?.index } : {}),
      });
      target.show();
      target.focus();
    } catch (error) {
      rollback(request.token);
      throw error;
    }
  };
  handle("paseo:window:reattachTabs", (event, value) => returnTabs(event, value, false));
  handle("paseo:window:transferTabs", (event, value) => returnTabs(event, value, true));
  handle("paseo:window:tabTransfersReady", (event) => {
    for (const [token, transfer] of pending) {
      if (transfer.target.webContents.id === event.sender.id && transfer.route)
        transfer.target.webContents.send("paseo:event:workspace-tabs-reattach", {
          token,
          route: transfer.route,
          paneId: transfer.paneId,
          index: transfer.index,
        });
    }
  });
  handle("paseo:window:acknowledgeTabs", (event, value) => {
    const { token, accepted } = (value ?? {}) as { token?: unknown; accepted?: unknown };
    const transfer = typeof token === "string" ? pending.get(token) : undefined;
    // A reopened window restores from its own saved copy; no move is waiting on it.
    if (!transfer && restored.has(event.sender.id) && origins.get(event.sender.id)?.token === token)
      return;
    if (
      !transfer ||
      transfer.target.webContents.id !== event.sender.id ||
      typeof accepted !== "boolean"
    )
      throw new Error("PREVIEW_IPC_DENIED: Invalid tab receipt");
    input
      .getWindow(transfer.sourceId)
      ?.webContents.send("paseo:event:workspace-tabs-receipt", { token, accepted });
  });
  handle("paseo:window:cancelDetach", (event, token) => {
    // A reopened window that found nothing to show closes itself.
    if (restored.has(event.sender.id) && origins.get(event.sender.id)?.token === token) {
      input.getWindow(event.sender.id)?.destroy();
      return;
    }
    if (typeof token === "string" && pending.get(token)?.sourceId === event.sender.id)
      rollback(token);
    if (typeof token === "string" && drags.get(token)?.sourceId === event.sender.id)
      drags.delete(token);
  });
  handle("paseo:window:completeDetach", (event, token) => {
    if (typeof token !== "string" || pending.get(token)?.sourceId !== event.sender.id) {
      throw new Error("PREVIEW_IPC_DENIED: Tab move is no longer pending");
    }
    const target = pending.get(token)?.target;
    pending.delete(token);
    drags.delete(token);
    if (target && !target.isDestroyed()) {
      const targetId = target.webContents.id;
      if (origins.get(targetId)?.token === token) settle(targetId, target);
    }
  });

  return {
    async restore(origin) {
      observeWindow(origin);
      for (const entry of restoring.values()) {
        try {
          await input.createWindow({
            initialRoute: entry.route,
            detachedTabToken: entry.token,
            bounds: entry.bounds,
            onCreated: (targetId) => {
              const target = input.getWindow(targetId);
              if (!target) throw new Error("The new window is unavailable");
              origins.set(targetId, { window: origin, route: entry.route, token: entry.token });
              restored.add(targetId);
              restoring.delete(entry.token);
              observeWindow(target);
              settle(targetId, target);
            },
          });
        } catch {
          restoring.delete(entry.token);
          console.warn("AMBLE_POPPED_OUT_WINDOW_NOT_REOPENED");
        }
      }
    },
    remember,
  };
}
