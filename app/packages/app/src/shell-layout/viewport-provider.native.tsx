import type { ReactNode } from "react";
import { requireNativeViewManager, requireOptionalNativeModule } from "expo-modules-core";
import { NativeViewportProviderView, type GeometryProbeProps } from "./native-viewport-provider";

const hasNativeWindowLayoutModule = requireOptionalNativeModule("AmbleWindowLayout") !== null;
const DefaultGeometryProbe = hasNativeWindowLayoutModule
  ? requireNativeViewManager<GeometryProbeProps>("AmbleWindowLayout")
  : null;

export function ViewportProvider({ children }: { children: ReactNode }) {
  return (
    <NativeViewportProviderView probeComponent={DefaultGeometryProbe}>
      {children}
    </NativeViewportProviderView>
  );
}
