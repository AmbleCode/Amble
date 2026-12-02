import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ReaderStatusView } from "@/features/file-previews/reader-chrome";
import { renderOfficeLayout, type RenderedOfficeLayout } from "./render.web";
import { OfficeReadError } from "../model";
import { LayoutZoomControls } from "./zoom-controls";
import { ViewportSurface } from "./surface.web";
import { createViewportState, type ViewportState, type ViewportSnapshot } from "./viewport-state";

export function OfficeLayoutView({
  bytes,
  format,
  slide,
  enabled = true,
  viewportState,
  onPages,
}: {
  bytes: Uint8Array;
  format: string;
  slide: number;
  enabled?: boolean;
  viewportState?: ViewportState;
  onPages?: (pages: number) => void;
}) {
  const id = useId();
  const owned = useRef({ bytes, format, version: 0, state: createViewportState() });
  if (owned.current.bytes !== bytes || owned.current.format !== format)
    owned.current = {
      bytes,
      format,
      version: owned.current.version + 1,
      state: createViewportState(),
    };
  const positions = viewportState ?? owned.current.state;
  const key = String(slide),
    sourceId = `office-${id}-${owned.current.version}-${slide}`;
  const scope = useMemo(
    () => ({ bytes, format, slide, enabled, controller: new AbortController() }),
    [bytes, format, slide, enabled],
  );
  const currentScope = useRef(scope);
  currentScope.current = scope;
  useLayoutEffect(() => () => scope.controller.abort(), [scope]);
  const currentPositions = useRef(positions);
  currentPositions.current = positions;
  const [rendered, setRendered] = useState<{
    scope: typeof scope;
    value: RenderedOfficeLayout | OfficeReadError;
  } | null>(null);
  const result = rendered?.scope === scope && enabled ? rendered.value : null;
  const [view, setView] = useState(() => ({ positions, key, zoom: positions.read(key).zoom }));
  if (view.positions !== positions || view.key !== key)
    setView({ positions, key, zoom: positions.read(key).zoom });
  const saved = positions.read(key);
  const viewport = useMemo(() => ({ ...saved, zoom: view.zoom }), [saved, view.zoom]);
  const [scale, setScale] = useState<number | undefined>();
  const remember = useCallback(
    (snapshot: ViewportSnapshot, actualScale: number) => {
      if (currentPositions.current !== positions) return;
      positions.write(key, snapshot);
      setScale(actualScale);
    },
    [positions, key],
  );
  const changeZoom = useCallback(
    (zoom: number | null) => {
      positions.write(key, { ...positions.read(key), zoom });
      setView({ positions, key, zoom });
    },
    [positions, key],
  );
  const zoomOut = useCallback(
    () => changeZoom(Math.max(0.01, (scale ?? 1) - 0.1)),
    [changeZoom, scale],
  );
  const zoomIn = useCallback(
    () => changeZoom(Math.min(2, (scale ?? 1) + 0.1)),
    [changeZoom, scale],
  );
  const fitWidth = useCallback(() => changeZoom(null), [changeZoom]);
  useEffect(() => {
    if (!scope.enabled) {
      setRendered(null);
      return () => scope.controller.abort();
    }
    const isActive = () => currentScope.current === scope && !scope.controller.signal.aborted;
    void renderOfficeLayout(bytes, format, slide, {
      signal: scope.controller.signal,
      isActive,
    }).then(
      (value) => {
        if (isActive()) {
          setRendered({ scope, value });
          onPages?.(value.pages);
        }
        return undefined;
      },
      (error) => {
        if (isActive())
          setRendered({
            scope,
            value:
              error instanceof OfficeReadError ? error : new OfficeReadError("OFFICE_UNSUPPORTED"),
          });
        return undefined;
      },
    );
    return () => scope.controller.abort();
  }, [scope, bytes, format, slide, onPages]);
  const ready = result !== null && !(result instanceof OfficeReadError);
  return (
    <View style={enabled ? styles.root : styles.inactive}>
      {enabled ? <LayoutRenderStatus result={result} /> : null}
      {enabled && ready ? (
        <LayoutZoomControls scale={scale} onOut={zoomOut} onIn={zoomIn} onFit={fitWidth} />
      ) : null}
      <ViewportSurface
        body={ready ? result.body : ""}
        width={ready ? result.width : 816}
        enabled={enabled && ready}
        sourceId={sourceId}
        viewport={viewport}
        onChange={remember}
      />
    </View>
  );
}
function LayoutRenderStatus({ result }: { result: RenderedOfficeLayout | OfficeReadError | null }) {
  if (result instanceof OfficeReadError)
    return (
      <ReaderStatusView
        kind="failed"
        code={result.code}
        message="Layout view is unavailable for this document. Choose Reading to view its text."
      />
    );
  return result === null ? (
    <ReaderStatusView kind="loading" message="Rendering document layout..." />
  ) : null;
}
const styles = StyleSheet.create(() => ({
  root: { flex: 1, minHeight: 0 },
  inactive: {
    position: "absolute",
    opacity: 0,
    pointerEvents: "none",
    width: "100%",
    height: "100%",
  },
}));
