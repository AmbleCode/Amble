// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import { createDesktopWindowOwner, type OwnedDesktopWindow } from "./desktop-window-owner.js";
import { createOwnedWindowRegistry } from "./owned-window-registry.js";

interface Target {
  id: string;
}

function harness() {
  const windows: OwnedDesktopWindow<Target>[] = [];
  const launches: Array<{ initialRoute: string | null; restoreWindowState: boolean }> = [];
  const sent: Array<{ webContentsId: number; target: Target }> = [];
  const shown: number[] = [];
  const focusedWindows: number[] = [];
  const restored: number[] = [];
  const minimized = new Set<number>();
  const closedHandlers = new Map<number, (webContentsId: number) => void>();
  const registry = createOwnedWindowRegistry<OwnedDesktopWindow<Target>>({
    webContentsId: (window) => window.webContentsId,
    isDestroyed: (window) => window.isDestroyed(),
  });
  let nextId = 1;
  let focused: OwnedDesktopWindow<Target> | null = null;
  const makeWindow = (webContentsId: number): OwnedDesktopWindow<Target> => ({
    webContentsId,
    isDestroyed: () => false,
    isVisible: () => true,
    isMinimized: () => false,
    restore: () => {},
    show: () => {},
    focus: () => {},
    sendNavigation: (target) => sent.push({ webContentsId, target }),
  });
  const addUnownedWindow = (webContentsId: number): OwnedDesktopWindow<Target> => {
    const window = makeWindow(webContentsId);
    windows.push(window);
    return window;
  };
  const owner = createDesktopWindowOwner<Target>({
    async create(input) {
      launches.push({
        initialRoute: input.initialRoute,
        restoreWindowState: input.restoreWindowState,
      });
      const id = nextId++;
      const window: OwnedDesktopWindow<Target> = {
        webContentsId: id,
        isDestroyed: () => false,
        isVisible: () => true,
        isMinimized: () => minimized.has(id),
        restore: () => restored.push(id),
        show: () => shown.push(id),
        focus: () => focusedWindows.push(id),
        sendNavigation: (target) => sent.push({ webContentsId: id, target }),
      };
      windows.push(window);
      registry.add(window);
      closedHandlers.set(id, input.onClosed);
      input.onCreated(id);
      return window;
    },
    windows: () => registry.windows(),
    focusedWindow: () => registry.focused(focused),
    navigationRoute: (target) => `/agent/${target.id}`,
    deliverNavigation: (_id, target) => target,
  });
  return {
    owner,
    launches,
    sent,
    shown,
    focusedWindows,
    restored,
    windows,
    minimize: (id: number) => minimized.add(id),
    addUnownedWindow,
    setFocused: (window: OwnedDesktopWindow<Target>) => {
      focused = window;
    },
    close: (id: number) => {
      registry.remove(id);
      closedHandlers.get(id)?.(id);
    },
  };
}

describe("desktop window owner", () => {
  it("restores only primary launches and routes pending projects per window", async () => {
    const h = harness();
    await h.owner.openPrimary({ pendingProjectPath: " /project/a " });
    await h.owner.openAdditional({ pendingProjectPath: "/project/b" });
    expect(h.launches).toEqual([
      { initialRoute: null, restoreWindowState: true },
      { initialRoute: null, restoreWindowState: false },
    ]);
    expect(h.owner.takePendingProject(1)).toBe("/project/a");
    expect(h.owner.takePendingProject(2)).toBe("/project/b");
  });

  it("focuses an existing window and delivers navigation through its inbox", async () => {
    const h = harness();
    await h.owner.openPrimary();
    h.setFocused(h.windows[0]);
    await h.owner.openOrFocusNavigation({ id: "agent-7" });
    expect(h.launches).toHaveLength(1);
    expect(h.sent).toEqual([{ webContentsId: 1, target: { id: "agent-7" } }]);
  });

  it("prefers the sender window when preferredWindow is specified", async () => {
    const h = harness();
    await h.owner.openPrimary();
    await h.owner.openAdditional();
    h.setFocused(h.windows[0]);

    await h.owner.openOrFocusNavigation({ id: "agent-9" }, { preferredWindow: h.windows[1] });
    expect(h.sent).toEqual([{ webContentsId: 2, target: { id: "agent-9" } }]);
  });

  it("accepts a preferred window wrapper matching an owned webContentsId", async () => {
    const h = harness();
    await h.owner.openPrimary();
    await h.owner.openAdditional();
    h.setFocused(h.windows[0]);

    const preferredWrapper = { ...h.windows[1] };
    await h.owner.openOrFocusNavigation({ id: "agent-10" }, { preferredWindow: preferredWrapper });
    expect(h.sent).toEqual([{ webContentsId: 2, target: { id: "agent-10" } }]);
  });

  it("removes pending routing state when a window closes", async () => {
    const h = harness();
    await h.owner.openAdditional({ pendingProjectPath: "/project/a" });
    h.close(1);
    expect(h.owner.takePendingProject(1)).toBeNull();
  });

  it("focuses and restores an existing window without launching another", async () => {
    const h = harness();
    await h.owner.openPrimary();
    h.minimize(1);
    await h.owner.focusPrimary();
    expect(h.launches).toHaveLength(1);
    expect(h.restored).toEqual([1]);
    expect(h.shown).toEqual([1]);
    expect(h.focusedWindows).toEqual([1]);
  });

  it("opens a primary window when an account return arrives with none", async () => {
    const h = harness();
    await h.owner.focusPrimary();
    expect(h.launches).toEqual([{ initialRoute: null, restoreWindowState: true }]);
  });

  it("opens a new window for each launch, leaving the open one alone", async () => {
    const h = harness();
    await h.owner.openPrimary();
    h.minimize(1);
    await h.owner.openAdditional({ pendingProjectPath: null });
    expect(h.launches).toHaveLength(2);
    expect(h.launches[1].restoreWindowState).toBe(false);
    expect(h.restored).toEqual([]);
    expect(h.focusedWindows).toEqual([]);
  });

  it("brings a minimized window back on repeated account returns", async () => {
    const h = harness();
    await h.owner.openPrimary();
    h.minimize(1);
    await h.owner.focusPrimary();
    await h.owner.focusPrimary();
    expect(h.launches).toHaveLength(1);
    expect(h.restored).toEqual([1, 1]);
    expect(h.shown).toEqual([1, 1]);
    expect(h.focusedWindows).toEqual([1, 1]);
    expect(h.sent).toEqual([]);
  });

  it("keeps an explicit project launch in its own new window", async () => {
    const h = harness();
    await h.owner.openPrimary({ pendingProjectPath: "/original" });
    await h.owner.openAdditional({ pendingProjectPath: "/requested" });
    expect(h.launches).toHaveLength(2);
    expect(h.owner.takePendingProject(1)).toBe("/original");
    expect(h.owner.takePendingProject(2)).toBe("/requested");
    expect(h.launches[1].restoreWindowState).toBe(false);
  });

  it("focuses the active window when multiple windows were explicitly opened", async () => {
    const h = harness();
    await h.owner.openPrimary();
    await h.owner.openAdditional();
    h.setFocused(h.windows[1]);
    await h.owner.focusPrimary();
    expect(h.launches).toHaveLength(2);
    expect(h.focusedWindows).toEqual([2]);
  });

  it("opens only one primary window for simultaneous returns with none open", async () => {
    const h = harness();
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const openPrimary = vi.spyOn(h.owner, "openPrimary").mockImplementation(() => pending);
    const first = h.owner.focusPrimary();
    const second = h.owner.focusPrimary();
    expect(openPrimary).toHaveBeenCalledTimes(1);
    release();
    await Promise.all([first, second]);
  });

  it("allows a return to retry after primary window creation fails", async () => {
    const h = harness();
    vi.spyOn(h.owner, "openPrimary").mockRejectedValueOnce(new Error("window failed"));
    await expect(h.owner.focusPrimary()).rejects.toThrow("window failed");
    await h.owner.focusPrimary();
    expect(h.launches).toEqual([{ initialRoute: null, restoreWindowState: true }]);
  });

  it("never selects a non app-owned popup as focused or fallback navigation target", async () => {
    const h = harness();
    await h.owner.openPrimary();
    const popup = h.addUnownedWindow(99);
    h.setFocused(popup);

    await h.owner.openOrFocusNavigation({ id: "agent-1" });

    expect(h.launches).toHaveLength(1);
    expect(h.sent).toEqual([{ webContentsId: 1, target: { id: "agent-1" } }]);
  });

  it("evicts closed app-owned windows from the registry", async () => {
    const h = harness();
    await h.owner.openPrimary();
    h.addUnownedWindow(99);
    h.close(1);
    h.setFocused(h.windows[0]);

    await h.owner.restoreWhenActivated();
    expect(h.launches).toEqual([
      { initialRoute: null, restoreWindowState: true },
      { initialRoute: null, restoreWindowState: true },
    ]);

    await h.owner.openOrFocusNavigation({ id: "agent-7" });
    expect(h.sent).toEqual([{ webContentsId: 2, target: { id: "agent-7" } }]);
  });

  it("restores the primary window on activation when no app-owned window is registered", async () => {
    const h = harness();

    await h.owner.restoreWhenActivated();

    expect(h.launches).toEqual([{ initialRoute: null, restoreWindowState: true }]);
  });

  it("creates a primary window instead of routing into a popup-only session", async () => {
    const h = harness();
    const popup = h.addUnownedWindow(99);
    h.setFocused(popup);

    await h.owner.openOrFocusNavigation({ id: "agent-3" });

    expect(h.launches).toEqual([{ initialRoute: "/agent/agent-3", restoreWindowState: true }]);
    expect(h.sent).toEqual([]);
  });

  it("keeps primary and additional app-owned windows selectable", async () => {
    const h = harness();
    await h.owner.openPrimary();
    await h.owner.openAdditional();
    const popup = h.addUnownedWindow(99);
    h.setFocused(popup);

    await h.owner.openOrFocusNavigation({ id: "agent-4" });
    expect(h.sent).toEqual([{ webContentsId: 1, target: { id: "agent-4" } }]);

    h.setFocused(h.windows[1]);
    await h.owner.openOrFocusNavigation({ id: "agent-5" });
    expect(h.sent).toEqual([
      { webContentsId: 1, target: { id: "agent-4" } },
      { webContentsId: 2, target: { id: "agent-5" } },
    ]);

    await h.owner.restoreWhenActivated();
    expect(h.launches).toHaveLength(2);
  });

  it("ignores a non app-owned preferred window", async () => {
    const h = harness();
    await h.owner.openPrimary();
    const popup = h.addUnownedWindow(99);

    await h.owner.openOrFocusNavigation({ id: "agent-6" }, { preferredWindow: popup });

    expect(h.sent).toEqual([{ webContentsId: 1, target: { id: "agent-6" } }]);
  });
});
