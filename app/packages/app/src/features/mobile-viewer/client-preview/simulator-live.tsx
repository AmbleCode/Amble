import type { SimulatorLiveProps } from "./live-stream";

/** Phones keep screenshots; live video plays in the desktop app (web build of this component). */
export function liveVideoSupported(): boolean {
  return false;
}

export function SimulatorLive(_props: SimulatorLiveProps) {
  return null;
}
