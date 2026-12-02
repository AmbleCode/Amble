import type { StreamDesktopScreen } from "@getpaseo/protocol/whole-desktop";
import type { CaptureTarget } from "./source-registry.js";

interface Point {
  x: number;
  y: number;
}
interface Display {
  id: number;
  displayFrequency?: number;
  bounds: { x: number; y: number; width: number; height: number };
}
interface Source {
  id: string;
  name: string;
  display_id: string;
}

export interface DesktopScreenDiscovery {
  screens: { descriptor: StreamDesktopScreen; target: CaptureTarget }[];
  sourceCount: number;
  displayCount: number;
  unmatchedSourceCount: number;
  singleDisplayFallback: boolean;
}

/** Windows display topology remains readable while UAC hides media sources.
 * Use OS display identity for the target; the capture factory resolves its
 * current Electron source, and the owner service rechecks the exact monitor.
 */
export function matchWindowsDesktopScreens(input: {
  sources: readonly Source[];
  displays: readonly Display[];
  dipToScreenPoint: (point: Point) => Point;
}): DesktopScreenDiscovery {
  const matched = matchDesktopScreens({ ...input, platform: "win32" });
  const fallback = matchDesktopScreens({
    ...input,
    platform: "win32",
    sources: input.displays.map((display, index) => ({
      id: `screen:os:${display.id}`,
      display_id: String(display.id),
      name:
        input.sources.find((source) => source.display_id === String(display.id))?.name ??
        `Screen ${index + 1}`,
    })),
  });
  return { ...matched, screens: fallback.screens };
}

/** Never guess among several displays when Electron omits a source display id. */
export function matchDesktopScreens(input: {
  sources: readonly Source[];
  displays: readonly Display[];
  platform: "win32" | "darwin";
  dipToScreenPoint?: (point: Point) => Point;
}): DesktopScreenDiscovery {
  const screens: DesktopScreenDiscovery["screens"] = [];
  const usedDisplays = new Set<number>();
  let unmatchedSourceCount = 0;
  let singleDisplayFallback = false;
  for (const source of input.sources) {
    let display = input.displays.find((item) => String(item.id) === source.display_id);
    if (
      !display &&
      !source.display_id &&
      input.sources.length === 1 &&
      input.displays.length === 1
    ) {
      display = input.displays[0];
      singleDisplayFallback = true;
    }
    if (!display || usedDisplays.has(display.id)) {
      unmatchedSourceCount += 1;
      continue;
    }
    const convert = input.platform === "win32" ? input.dipToScreenPoint : undefined;
    const topLeft = convert?.({ x: display.bounds.x, y: display.bounds.y }) ?? {
      x: display.bounds.x,
      y: display.bounds.y,
    };
    const bottomRight = convert?.({
      x: display.bounds.x + display.bounds.width,
      y: display.bounds.y + display.bounds.height,
    }) ?? {
      x: display.bounds.x + display.bounds.width,
      y: display.bounds.y + display.bounds.height,
    };
    const bounds = {
      x: topLeft.x,
      y: topLeft.y,
      width: bottomRight.x - topLeft.x,
      height: bottomRight.y - topLeft.y,
    };
    if (bounds.width <= 0 || bounds.height <= 0) {
      unmatchedSourceCount += 1;
      continue;
    }
    usedDisplays.add(display.id);
    screens.push({
      descriptor: {
        id: `desktop-screen-${display.id}`,
        label: source.name.slice(0, 200),
        width: display.bounds.width,
        height: display.bounds.height,
        ...(typeof display.displayFrequency === "number" &&
        Number.isFinite(display.displayFrequency) &&
        display.displayFrequency >= 1 &&
        display.displayFrequency <= 1000
          ? { refreshHz: display.displayFrequency }
          : {}),
      },
      target: {
        rawSourceId: source.id,
        ...(source.display_id ? { displayId: source.display_id } : {}),
        screenBounds: bounds,
      },
    });
  }
  return {
    screens,
    sourceCount: input.sources.length,
    displayCount: input.displays.length,
    unmatchedSourceCount,
    singleDisplayFallback,
  };
}
