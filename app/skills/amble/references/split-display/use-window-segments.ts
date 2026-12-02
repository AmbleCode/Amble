import { useSyncExternalStore } from "react";
import { Dimensions, Platform } from "react-native";
import {
  describeSegments,
  fullViewport,
  readViewportSegments,
  sameSegments,
  subscribeViewportSegments,
  type Segment,
  type SegmentWindow,
  type WindowSegments,
} from "./segments";

/**
 * Where native (iOS/Android) segments would come from. No public iPhone Duo API exists to wire
 * up, so native reports one screen until an app registers a source here, for example a native
 * module that reads the platform's fold/posture API.
 */
export interface NativeSegmentSource {
  read(): Segment[];
  subscribe(listener: () => void): () => void;
}

let nativeSource: NativeSegmentSource | null = null;
const nativeListeners = new Set<() => void>();

export function setNativeSegmentSource(source: NativeSegmentSource | null): void {
  nativeSource = source;
  for (const listener of nativeListeners) listener();
}

let cached: WindowSegments = describeSegments(fullViewport(0, 0));

function snapshot(read: () => Segment[]): WindowSegments {
  const segments = read();
  if (!sameSegments(segments, cached.segments)) cached = describeSegments(segments);
  return cached;
}

function webWindow(): SegmentWindow | null {
  return typeof window === "undefined" ? null : (window as unknown as SegmentWindow);
}

function subscribe(listener: () => void): () => void {
  const win = Platform.OS === "web" ? webWindow() : null;
  if (win) return subscribeViewportSegments(win, listener);
  nativeListeners.add(listener);
  const unsubscribeSource = nativeSource?.subscribe(listener);
  const dimensions = Dimensions.addEventListener("change", listener);
  return () => {
    nativeListeners.delete(listener);
    unsubscribeSource?.();
    dimensions.remove();
  };
}

function getSnapshot(): WindowSegments {
  const win = Platform.OS === "web" ? webWindow() : null;
  if (win) return snapshot(() => readViewportSegments(win));
  return snapshot(() => {
    const { width, height } = Dimensions.get("window");
    return nativeSource?.read() ?? fullViewport(width, height);
  });
}

/**
 * The screens the app is shown on. Re-renders when the device folds, unfolds or rotates. On an
 * ordinary display it returns one segment, so a layout written for two screens still works.
 */
export function useWindowSegments(): WindowSegments {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
