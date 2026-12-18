import type { Rect } from "./redact.js";

/** One picture and where its top left sits on screen, in the capture library's coordinates. */
export interface Frame {
  png: Buffer;
  origin: { x: number; y: number };
  /** Picture pixels per screen coordinate unit. */
  scale: number;
}

export interface ScreenWindow {
  id: number;
  pid: number;
  app: string;
  title: string;
  rect: Rect;
}

export interface ScreenCapture {
  windows(): ScreenWindow[];
  /** `pointWidth` is the display's width in the library's coordinate units. */
  display(point: { x: number; y: number }, pointWidth?: number): Promise<Frame>;
  window(id: number): Promise<Frame>;
}

/** Loaded on first use, so a missing native package only affects this feature. */
export function loadScreenCapture(): ScreenCapture {
  const { Monitor, Window } = require("node-screenshots") as typeof import("node-screenshots");
  const all = () =>
    Window.all().filter(
      (window) => !window.isMinimized() && window.width() > 1 && window.height() > 1,
    );
  const rectOf = (window: InstanceType<typeof Window>): Rect => ({
    x: window.x(),
    y: window.y(),
    width: window.width(),
    height: window.height(),
  });
  return {
    windows: () =>
      all().map((window) => ({
        id: window.id(),
        pid: window.pid(),
        app: window.appName(),
        title: window.title(),
        rect: rectOf(window),
      })),
    async display(point, pointWidth) {
      const monitor = Monitor.fromPoint(Math.round(point.x), Math.round(point.y));
      if (!monitor) throw new Error("SCREEN_ASK_CAPTURE_FAILED");
      const image = await monitor.captureImage();
      return {
        png: await image.toPng(),
        origin: { x: monitor.x(), y: monitor.y() },
        scale: image.width / (pointWidth ?? monitor.width()),
      };
    },
    async window(id) {
      const window = all().find((candidate) => candidate.id() === id);
      if (!window) throw new Error("SCREEN_ASK_WINDOW_GONE");
      const image = await window.captureImage();
      return {
        png: await image.toPng(),
        origin: { x: window.x(), y: window.y() },
        scale: image.width / window.width(),
      };
    },
  };
}
