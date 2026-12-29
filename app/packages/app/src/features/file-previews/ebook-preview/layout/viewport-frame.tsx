import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  ViewportSurface,
  LayoutZoomControls,
  type ViewportSnapshot,
} from "@/features/file-previews/office-preview/surfaces/index";
import type { LayoutFrameProps } from "./frame-props";
import { BookBar } from "./book-bar";
/** Root owns sandbox/CSP/bridge/media disposal; this adapter owns chapter location and geometry. */
export function LayoutFrame({
  document,
  width,
  title,
  testID,
  enabled,
  sourceId,
  positions,
  isCurrent,
  leading,
}: LayoutFrameProps) {
  const surfaceRoot = useRef<View>(null);
  const windowWidth = useWindowDimensions().width;
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const live = useRef({ positions, isCurrent, enabled });
  live.current = { positions, isCurrent, enabled };
  const onSurfaceLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const current = live.current;
      const availableWidth = event.nativeEvent.layout.width;
      if (
        current.enabled &&
        current.positions === positions &&
        current.isCurrent() &&
        availableWidth > 0
      )
        setMeasuredWidth(Math.round(availableWidth));
    },
    [positions],
  );
  useLayoutEffect(() => {
    if (!enabled) return;
    let active = true;
    // The outer retained pane can deliver its layout event while still hidden.
    // Measure this visible column through the existing native/web View API.
    surfaceRoot.current?.measure((_x, _y, availableWidth) => {
      if (
        active &&
        live.current.positions === positions &&
        live.current.isCurrent() &&
        availableWidth > 0
      )
        setMeasuredWidth(Math.round(availableWidth));
    });
    return () => {
      active = false;
    };
  }, [document, enabled, positions, sourceId, width, windowWidth]);
  const [zoom, setZoom] = useState(() => ({
    positions,
    sourceId,
    value: positions.read(sourceId).zoom,
  }));
  if (zoom.positions !== positions || zoom.sourceId !== sourceId)
    setZoom({ positions, sourceId, value: positions.read(sourceId).zoom });
  const saved = positions.read(sourceId);
  const viewport = useMemo(() => ({ ...saved, zoom: zoom.value }), [saved, zoom.value]);
  const [scale, setScale] = useState<number>();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const remember = useCallback(
    (snapshot: ViewportSnapshot, actualScale: number) => {
      if (live.current.positions !== positions || !live.current.isCurrent()) return;
      positions.write(sourceId, snapshot);
      if (mounted.current) setScale(actualScale);
    },
    [positions, sourceId],
  );
  const changeZoom = useCallback(
    (value: number | null) => {
      if (!isCurrent()) return;
      positions.write(sourceId, { ...positions.read(sourceId), zoom: value });
      setZoom({ positions, sourceId, value });
    },
    [positions, sourceId, isCurrent],
  );
  const out = useCallback(
    () => changeZoom(Math.max(0.01, (scale ?? 1) - 0.1)),
    [changeZoom, scale],
  );
  const fit = useCallback(() => changeZoom(null), [changeZoom]);
  const inside = useCallback(
    () => changeZoom(Math.min(2, (scale ?? 1) + 0.1)),
    [changeZoom, scale],
  );
  const authoredWidth = document.rendition === "pre-paginated" ? document.size?.width : undefined;
  const pageWidth = authoredWidth ?? Math.min(4000, Math.max(200, measuredWidth || width));
  return (
    <View
      ref={surfaceRoot}
      onLayout={onSurfaceLayout}
      style={styles.root}
      testID={testID}
      accessibilityLabel={title}
    >
      {enabled ? (
        <BookBar>
          {leading}
          <LayoutZoomControls scale={scale} onOut={out} onFit={fit} onIn={inside} inline />
        </BookBar>
      ) : null}
      <ViewportSurface
        body={document.body}
        width={pageWidth}
        enabled={enabled && (authoredWidth !== undefined || measuredWidth > 0)}
        sourceId={sourceId}
        viewport={viewport}
        onChange={remember}
      />
    </View>
  );
}
const styles = StyleSheet.create(() => ({ root: { flex: 1, minHeight: 0, minWidth: 0 } }));
