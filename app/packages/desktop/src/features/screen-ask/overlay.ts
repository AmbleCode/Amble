import { pathToFileURL } from "node:url";
import { ipcMain } from "electron";
import { unpackedPath } from "./unpacked.js";

/**
 * The region-drawing overlay (electron-screenshots), used for one pick at a time.
 *
 * Two of its defaults are replaced: its own capture (so it only ever sees the picture with
 * excluded apps and password fields already blacked out), and its finish actions, which
 * would otherwise copy the picture to the clipboard or save it to a file.
 */
export interface RegionDisplay {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor: number;
}

const CHANNELS = ["ready", "reset", "ok", "save", "cancel"].map((name) => `SCREENSHOTS:${name}`);

interface Overlay {
  capture(display: RegionDisplay): Promise<string>;
  startCapture(): Promise<void>;
  endCapture(): Promise<void>;
  on(event: string, listener: (...args: never[]) => void): void;
  $view: { webContents: Electron.WebContents & { close(): void } };
}

export async function pickRegion(
  frozen: (display: RegionDisplay) => Promise<string>,
): Promise<Buffer | null> {
  const { default: Screenshots } = (await import("electron-screenshots")) as unknown as {
    default: { default?: new () => Overlay } & (new () => Overlay);
  };
  const Constructor = Screenshots.default ?? Screenshots;
  const overlay = new Constructor();
  overlay.capture = frozen;
  // The library loads its page from inside app.asar, so it is loaded again from the real file.
  const page = require.resolve("react-screenshots/dist/electron.html");
  if (unpackedPath(page) !== page) {
    void overlay.$view.webContents.loadURL(pathToFileURL(unpackedPath(page)).href);
  }
  try {
    return await new Promise<Buffer | null>((resolve, reject) => {
      const finish = (event: { preventDefault(): void }, buffer: Buffer) => {
        event.preventDefault();
        resolve(Buffer.from(buffer));
      };
      overlay.on("ok", finish as (...args: never[]) => void);
      overlay.on("save", finish as (...args: never[]) => void);
      overlay.on("cancel", ((event: { preventDefault(): void }) => {
        event.preventDefault();
        resolve(null);
      }) as (...args: never[]) => void);
      overlay.on("windowClosed", () => resolve(null));
      overlay.$view.webContents.on("before-input-event", (event, input) => {
        if (input.key !== "Escape") return;
        event.preventDefault();
        resolve(null);
      });
      overlay.startCapture().catch(reject);
    });
  } finally {
    // The overlay page holds the frozen screen, so it is destroyed, not kept for next time.
    await overlay.endCapture().catch(() => undefined);
    overlay.$view.webContents.close();
    for (const channel of CHANNELS) ipcMain.removeAllListeners(channel);
  }
}
