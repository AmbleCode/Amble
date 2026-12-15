import { BrowserWindow, screen } from "electron";

/**
 * The on-screen notice, with Stop, on a computer while an agent can control it (ADR-0165). It is an
 * Amble window, so the helper keeps the agent from clicking it. It never takes focus.
 */
export interface AgentOverlay {
  /** False when the notice could not be shown, in which case the agent gets no input. */
  show(displayId: string, onStop: () => void): Promise<boolean>;
  setHeld(displayId: string, held: boolean): void;
  hide(displayId: string): void;
  close(): void;
}

const WIDTH = 380;
const HEIGHT = 56;
const ACTIVE_TEXT = "An agent can control this computer";
const HELD_TEXT = "You have control";

function page(): string {
  const html = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  html,body{margin:0;height:100%;overflow:hidden;user-select:none}
  body{display:flex;align-items:center;gap:12px;padding:0 10px 0 16px;box-sizing:border-box;
    background:#1c1c1e;color:#fff;border:2px solid #ff9f0a;border-radius:12px;
    font:600 13px system-ui,sans-serif}
  span{flex:1}
  a{padding:7px 18px;border-radius:8px;background:#d92d20;color:#fff;text-decoration:none}
</style>
<span id="state">${ACTIVE_TEXT}</span><a href="#stop">Stop</a>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

export function createAgentOverlay(): AgentOverlay {
  const shown = new Map<string, BrowserWindow[]>();
  const hide = (displayId: string) => {
    const windows = shown.get(displayId) ?? [];
    shown.delete(displayId);
    for (const window of windows) if (!window.isDestroyed()) window.destroy();
  };
  const open = async (
    area: { x: number; y: number; width: number; height: number },
    onStop: () => void,
    stillWanted: () => boolean,
  ): Promise<BrowserWindow> => {
    const window = new BrowserWindow({
      x: Math.round(area.x + (area.width - WIDTH) / 2),
      y: area.y + 8,
      width: WIDTH,
      height: HEIGHT,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    window.setAlwaysOnTop(true, "screen-saver");
    if (process.platform === "darwin")
      window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    // Stop is a same-page link, so the page needs no preload and no channel into the app.
    window.webContents.on("did-navigate-in-page", (_event, url) => {
      // Deferred: Stop destroys this window, which should not happen inside its own event.
      if (url.endsWith("#stop")) setImmediate(onStop);
    });
    // Closed by anything but us means the person wants it gone: treat it as Stop.
    window.on("closed", () => {
      if (stillWanted()) onStop();
    });
    await window.loadURL(page());
    window.showInactive();
    return window;
  };
  return {
    async show(displayId, onStop) {
      hide(displayId);
      const displays = screen.getAllDisplays();
      const target = displays.find((entry) => String(entry.id) === displayId);
      if (!target) return false;
      // Also on the main screen, where a person is most likely to be looking.
      const primary = screen.getPrimaryDisplay();
      const areas = [target, ...(String(primary.id) === displayId ? [] : [primary])];
      const windows: BrowserWindow[] = [];
      shown.set(displayId, windows);
      try {
        for (const entry of areas) {
          windows.push(await open(entry.workArea, onStop, () => shown.get(displayId) === windows));
        }
        return true;
      } catch {
        hide(displayId);
        return false;
      }
    },
    setHeld(displayId, held) {
      const text = JSON.stringify(held ? HELD_TEXT : ACTIVE_TEXT);
      for (const window of shown.get(displayId) ?? []) {
        if (window.isDestroyed()) continue;
        void window.webContents
          .executeJavaScript(`document.getElementById("state").textContent = ${text}`)
          .catch(() => undefined);
      }
    },
    hide,
    close() {
      for (const displayId of [...shown.keys()]) hide(displayId);
    },
  };
}
