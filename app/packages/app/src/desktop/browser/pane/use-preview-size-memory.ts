import { useCallback, useLayoutEffect, useRef } from "react";
import { findBrowserDevicePreset } from "@getpaseo/protocol/browser-automation/device-presets";
import {
  rememberedPreviewSize,
  useBrowserStore,
  type BrowserViewport,
  type PreviewSizeScope,
} from "@/desktop/browser/store";

/**
 * Puts the saved size back on a preview's browser whenever that browser appears: a new tab,
 * a restart, or a private viewer whose record was rebuilt. Later resizes by automation stay.
 */
export function usePreviewSizeMemory({
  browserId,
  scope,
}: {
  browserId: string;
  scope: PreviewSizeScope | undefined;
}) {
  const hasRecord = useBrowserStore((state) => Boolean(state.browsersById[browserId]));
  const saved = useBrowserStore((state) =>
    scope ? rememberedPreviewSize(state.previewSizesByKey, scope) : undefined,
  );
  // The scope object is rebuilt on each render; its contents identify it.
  const scopeId = scope ? JSON.stringify(scope) : null;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  useLayoutEffect(() => {
    const current = scopeRef.current;
    if (!current || !hasRecord) return;
    const store = useBrowserStore.getState();
    const size = rememberedPreviewSize(store.previewSizesByKey, current);
    if (!size) return;
    // A saved named device brings its emulation back, unless its size has since been changed.
    const device = size.presetId ? findBrowserDevicePreset(size.presetId) : null;
    const isDeviceSize =
      device &&
      size.viewport.mode === "fixed" &&
      size.viewport.width === device.width &&
      size.viewport.height === device.height;
    if (isDeviceSize) store.setBrowserDevice(browserId, device);
    else store.setBrowserViewport(browserId, size.viewport);
  }, [browserId, hasRecord, scopeId]);

  const rememberSize = useCallback((viewport: BrowserViewport, presetId?: string | null) => {
    const current = scopeRef.current;
    if (current) useBrowserStore.getState().rememberPreviewSize(current, { viewport, presetId });
  }, []);
  const handleSelectCustomSize = useCallback(() => {
    const viewport = useBrowserStore.getState().browsersById[browserId]?.viewport;
    if (viewport) rememberSize(viewport, null);
  }, [browserId, rememberSize]);

  return { rememberedPresetId: saved?.presetId, rememberSize, handleSelectCustomSize };
}
