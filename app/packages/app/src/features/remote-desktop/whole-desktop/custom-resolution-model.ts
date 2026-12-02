import {
  supportsVirtualDisplaySelection,
  type StreamVirtualDisplayCustomCapability,
  type StreamVirtualDisplayCustomRefreshCapability,
  type StreamVirtualDisplayCustomMode,
} from "@getpaseo/protocol/whole-desktop";

export interface CustomResolutionState {
  width: string;
  height: string;
  refreshHz: string;
  widthError: string | null;
  heightError: string | null;
  refreshError: string | null;
  refreshEditable: boolean;
  error: string | null;
  mode: StreamVirtualDisplayCustomMode | null;
  revision: number;
  activated: boolean;
}

function dimensionError(text: string, min: number, max: number): string | null {
  return /^\d+$/.test(text) &&
    Number.isSafeInteger(Number(text)) &&
    Number(text) >= min &&
    Number(text) <= max
    ? null
    : `Whole pixels: ${min}–${max}.`;
}

function refreshRateError(
  text: string,
  fixedHz: number,
  capability?: StreamVirtualDisplayCustomRefreshCapability,
): string | null {
  if (!capability)
    return text === String(fixedHz)
      ? null
      : "This computer supports 60 Hz only. Refresh its status after updating Amble.";
  return dimensionError(text, capability.minHz, capability.maxHz)
    ? `Whole hertz: ${capability.minHz}–${capability.maxHz}.`
    : null;
}

/** Own raw edits, including partial/invalid values. Never return an older valid size. */
export function openCustomResolutionModel({
  width,
  height,
  capability,
  refreshCapability,
  refreshHz = 60,
}: {
  width: number;
  height: number;
  capability?: StreamVirtualDisplayCustomCapability;
  refreshCapability?: StreamVirtualDisplayCustomRefreshCapability;
  refreshHz?: number;
}) {
  let rawWidth = String(width);
  let rawHeight = String(height);
  let rawRefresh = String(refreshHz);
  let bounds = capability;
  let refreshBounds = refreshCapability;
  let revision = 0;
  let activated = Boolean(capability);
  let snapshot: (() => { width: string; height: string; refreshHz?: string }) | null = null;
  let captureFailed = false;
  let closed = false;
  const listeners = new Set<() => void>();
  function derive(): CustomResolutionState {
    const widthError = bounds ? dimensionError(rawWidth, bounds.minWidth, bounds.maxWidth) : null;
    const heightError = bounds
      ? dimensionError(rawHeight, bounds.minHeight, bounds.maxHeight)
      : null;
    const refreshError = refreshRateError(rawRefresh, bounds?.refreshHz ?? 60, refreshBounds);
    let mode: StreamVirtualDisplayCustomMode | null = null;
    let error = bounds ? null : "Custom resolution is not available on this computer.";
    if (bounds && !widthError && !heightError && !refreshError) {
      const candidate = {
        kind: "custom" as const,
        width: Number(rawWidth),
        height: Number(rawHeight),
        refreshHz: Number(rawRefresh),
      };
      if (
        supportsVirtualDisplaySelection(
          { modes: [], customMode: bounds, customRefreshRate: refreshBounds },
          candidate,
        )
      )
        mode = candidate;
      else error = `Use a resolution with at most ${bounds.maxPixels.toLocaleString()} pixels.`;
    }
    if (captureFailed) {
      mode = null;
      error = "Finish editing the resolution and try again.";
    }
    return {
      width: rawWidth,
      height: rawHeight,
      refreshHz: rawRefresh,
      widthError,
      heightError,
      refreshError,
      refreshEditable: Boolean(refreshBounds),
      error,
      mode,
      revision,
      activated,
    };
  }
  let state = derive();
  function publish() {
    if (closed) return;
    state = derive();
    listeners.forEach((listener) => listener());
  }
  return {
    getState: () => state,
    attachEditingSnapshot(read: () => { width: string; height: string; refreshHz?: string }) {
      snapshot = read;
      return () => {
        if (snapshot === read) snapshot = null;
      };
    },
    getSubmission() {
      try {
        const current = snapshot?.();
        if (current) {
          rawWidth = current.width;
          rawHeight = current.height;
          rawRefresh = current.refreshHz ?? rawRefresh;
        }
        captureFailed = false;
      } catch {
        captureFailed = true;
      }
      publish();
      return state.mode;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setWidth(value: string) {
      rawWidth = value;
      publish();
    },
    setHeight(value: string) {
      rawHeight = value;
      publish();
    },
    setRefresh(value: string) {
      rawRefresh = value;
      publish();
    },
    setRefreshCapability(value: StreamVirtualDisplayCustomRefreshCapability | undefined) {
      if (refreshBounds === value) return;
      refreshBounds = value;
      publish();
    },
    setCapability(value: StreamVirtualDisplayCustomCapability | undefined) {
      if (bounds === value) return;
      bounds = value;
      activated ||= Boolean(value);
      publish();
    },
    setDimensions(nextWidth: number, nextHeight: number) {
      rawWidth = String(nextWidth);
      rawHeight = String(nextHeight);
      revision += 1;
      publish();
    },
    orient(value: "portrait" | "landscape") {
      const portrait = Number(rawHeight) > Number(rawWidth);
      if ((value === "portrait") !== portrait) {
        [rawWidth, rawHeight] = [rawHeight, rawWidth];
        revision += 1;
        publish();
      }
    },
    close() {
      closed = true;
      snapshot = null;
      listeners.clear();
    },
  };
}
export type CustomResolutionModel = ReturnType<typeof openCustomResolutionModel>;
