import { useEffect } from "react";
import { getDesktopHost } from "@/desktop/host";
import { rendererDiagnosticsEnabled, startRendererSampler } from "./renderer-sampler";

/** Feeds the desktop's crash log with renderer health samples while the window is open. */
export function RendererHealthReporter(): null {
  useEffect(() => {
    const bridge = getDesktopHost()?.rendererDiagnostics;
    if (!bridge || !rendererDiagnosticsEnabled()) return undefined;
    return startRendererSampler({ send: (sample) => bridge.sample(sample) });
  }, []);
  return null;
}
