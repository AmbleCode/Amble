import { useCallback, useId, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { LayoutZoomControls } from "./zoom-controls";
import { nativeLayoutDocument } from "./native-document";
import { ViewportSurface } from "./surface";
import { createViewportState, type ViewportSnapshot, type ViewportState } from "./viewport-state";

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
  const scope = useMemo(() => ({ bytes, format, slide, enabled }), [bytes, format, slide, enabled]);
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const currentPositions = useRef(positions);
  currentPositions.current = positions;
  const [view, setView] = useState(() => ({ positions, key, zoom: positions.read(key).zoom }));
  if (view.positions !== positions || view.key !== key)
    setView({ positions, key, zoom: positions.read(key).zoom });
  const saved = positions.read(key);
  const viewport = useMemo(() => ({ ...saved, zoom: view.zoom }), [saved, view.zoom]);
  const [feedback, setFeedback] = useState<{ scope: typeof scope; scale: number } | null>(null);
  const current = feedback?.scope === scope && enabled ? feedback : null;
  const remember = useCallback(
    (snapshot: ViewportSnapshot, scale: number) => {
      if (positions !== currentPositions.current) return;
      positions.write(key, snapshot);
      if (currentScope.current === scope) setFeedback({ scope, scale });
    },
    [positions, key, scope],
  );
  const changeZoom = useCallback(
    (zoom: number | null) => {
      positions.write(key, { ...positions.read(key), zoom });
      setView({ positions, key, zoom });
    },
    [positions, key],
  );
  const zoomOut = useCallback(
    () => changeZoom(Math.max(0.01, (current?.scale ?? 1) - 0.1)),
    [changeZoom, current?.scale],
  );
  const zoomIn = useCallback(
    () => changeZoom(Math.min(2, (current?.scale ?? 1) + 0.1)),
    [changeZoom, current?.scale],
  );
  const fitWidth = useCallback(() => changeZoom(null), [changeZoom]);
  const buildDocument = useCallback(
    (frameId: string, snapshot: ViewportSnapshot) =>
      nativeLayoutDocument(bytes, format, slide, null, frameId, {
        sourceId: frameId,
        viewport: snapshot,
      }),
    [bytes, format, slide],
  );
  const onDocumentMessage = useCallback(
    (message: unknown) => {
      if (
        !scope.enabled ||
        currentScope.current !== scope ||
        typeof message !== "object" ||
        !message
      )
        return;
      const data = message as Record<string, unknown>;
      if (
        data.type !== "layout.ready" ||
        typeof data.scale !== "number" ||
        !Number.isFinite(data.scale) ||
        data.scale <= 0 ||
        data.scale > 2 ||
        !Number.isInteger(data.pages) ||
        Number(data.pages) < 1 ||
        Number(data.pages) > 200 ||
        !Number.isInteger(data.partial) ||
        Number(data.partial) < 0 ||
        Number(data.partial) > 100000
      )
        return;
      setFeedback({ scope, scale: data.scale });
      onPages?.(Number(data.pages));
    },
    [scope, onPages],
  );
  return (
    <View style={enabled ? styles.root : styles.inactive}>
      {enabled ? (
        <LayoutZoomControls
          scale={current?.scale}
          disabled={!current}
          onOut={zoomOut}
          onIn={zoomIn}
          onFit={fitWidth}
        />
      ) : null}
      <ViewportSurface
        body=""
        width={816}
        enabled={enabled}
        sourceId={sourceId}
        viewport={viewport}
        onChange={remember}
        buildDocument={buildDocument}
        onDocumentMessage={onDocumentMessage}
      />
    </View>
  );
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
