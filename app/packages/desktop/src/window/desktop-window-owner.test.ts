// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import { createDesktopWindowOwner, type OwnedDesktopWindow } from "./desktop-window-owner.js";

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
  let nextId = 1;
  let focused: OwnedDesktopWindow<Target> | null = null;
  let closeWindow = (_id: number) => {};
  const owner = createDesktopWindowOwner<Target>({
    async create(input) {
      launches.push({
        initialRoute: input.initialRoute,
        restoreWindowState: input.restoreWindowState,
      });
      const id = nextId++;
      closeWindow = input.onClosed;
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
      input.onCreated(id);
      return window;
    },
    windows: () => windows,
    focusedWindow: () => focused,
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
    setFocused: (window: OwnedDesktopWindow<Target>) => {
      focused = window;
    },
    close: (id: number) => closeWindow(id),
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

  it("reuses the current window for repeated ordinary app launches", async () => {
    const h = harness();
    await h.owner.openPrimary();
    h.minimize(1);
    await h.owner.openFromLaunch();
    await h.owner.openFromLaunch({ pendingProjectPath: null });
    expect(h.launches).toHaveLength(1);
    expect(h.restored).toEqual([1, 1]);
    expect(h.shown).toEqual([1, 1]);
    expect(h.focusedWindows).toEqual([1, 1]);
    expect(h.sent).toEqual([]);
  });

  it("keeps an explicit project launch in its own new window", async () => {
    const h = harness();
    await h.owner.openPrimary({ pendingProjectPath: "/original" });
    await h.owner.openFromLaunch({ pendingProjectPath: "/requested" });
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
    await h.owner.openFromLaunch();
    expect(h.launches).toHaveLength(2);
    expect(h.focusedWindows).toEqual([2]);
  });

  it("opens only one primary window for simultaneous relaunches with none open", async () => {
    const h = harness();
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const openPrimary = vi.spyOn(h.owner, "openPrimary").mockImplementation(() => pending);
    const first = h.owner.openFromLaunch();
    const second = h.owner.openFromLaunch();
    expect(openPrimary).toHaveBeenCalledTimes(1);
    release();
    await Promise.all([first, second]);
  });

  it("allows a relaunch to retry after primary window creation fails", async () => {
    const h = harness();
    vi.spyOn(h.owner, "openPrimary").mockRejectedValueOnce(new Error("window failed"));
    await expect(h.owner.openFromLaunch()).rejects.toThrow("window failed");
    await h.owner.openFromLaunch();
    expect(h.launches).toEqual([{ initialRoute: null, restoreWindowState: true }]);
  });
});
