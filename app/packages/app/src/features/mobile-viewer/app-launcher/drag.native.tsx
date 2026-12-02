import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import {
  LauncherDragContext,
  type LauncherDragCellProps,
  type LauncherDragSurfaceProps,
} from "./drag.types";

const LONG_PRESS_MS = 300;
const PRESS_SUPPRESSION_MS = 250;

interface TargetRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CellSize {
  width: number;
  height: number;
}

interface NativeSurfaceContextValue {
  beginDrag(id: string, x: number, y: number): void;
  moveDrag(id: string, x: number, y: number): void;
  commitDrag(id: string): void;
  cancelDrag(id: string): void;
  setCellNode(id: string, node: View | null): void;
  setCellSize(id: string, size: CellSize): void;
  setPreview(id: string, node: ReactNode): void;
  clearPreview(id: string): void;
  suppressPressUntilRef: { current: number };
}

const NativeSurfaceContext = createContext<NativeSurfaceContextValue | null>(null);

function rectContains(rect: TargetRect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

function upsertTargetRect(rects: readonly TargetRect[], next: TargetRect): TargetRect[] {
  return [...rects.filter((rect) => rect.id !== next.id), next];
}

export function LauncherDragSurface({
  onDrop,
  disabled = false,
  hoverHoldMs = 0,
  onDragActiveChange,
  children,
}: LauncherDragSurfaceProps) {
  const surfaceRef = useRef<View>(null);
  const cellNodesRef = useRef(new Map<string, View | null>());
  const cellSizesRef = useRef(new Map<string, CellSize>());
  const previewsRef = useRef(new Map<string, ReactNode>());
  const rectsRef = useRef<TargetRect[]>([]);
  const originRef = useRef({ x: 0, y: 0 });
  const activeRef = useRef<string | null>(null);
  const hoverRef = useRef<string | null>(null);
  const readyTargetRef = useRef<string | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressPressUntilRef = useRef(0);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  const onDragActiveChangeRef = useRef(onDragActiveChange);
  onDragActiveChangeRef.current = onDragActiveChange;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [readyTargetId, setReadyTargetId] = useState<string | null>(null);
  const [hoverRect, setHoverRect] = useState<TargetRect | null>(null);
  const [previewState, setPreviewState] = useState<{ node: ReactNode; size: CellSize } | null>(
    null,
  );
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const pointerX = useSharedValue(0);
  const pointerY = useSharedValue(0);
  const grabX = useSharedValue(0);
  const grabY = useSharedValue(0);
  const previewStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: pointerX.value - originX.value - grabX.value },
      { translateY: pointerY.value - originY.value - grabY.value },
    ],
  }));

  useEffect(
    () => () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    },
    [],
  );

  const measureTargets = useCallback(() => {
    const node = surfaceRef.current;
    if (!node) return;
    node.measureInWindow((x, y) => {
      originRef.current = { x, y };
      originX.value = x;
      originY.value = y;
      rectsRef.current = [];
      for (const [id, cell] of cellNodesRef.current) {
        if (!cell) continue;
        cell.measureInWindow((cellX, cellY, width, height) => {
          rectsRef.current = upsertTargetRect(rectsRef.current, {
            id,
            x: cellX,
            y: cellY,
            width,
            height,
          });
        });
      }
    });
  }, [originX, originY]);

  const beginDrag = useCallback(
    (id: string, x: number, y: number) => {
      if (disabledRef.current || activeRef.current) return;
      activeRef.current = id;
      hoverRef.current = null;
      readyTargetRef.current = null;
      suppressPressUntilRef.current = Number.POSITIVE_INFINITY;
      pointerX.value = x;
      pointerY.value = y;
      const size = cellSizesRef.current.get(id) ?? { width: 0, height: 0 };
      grabX.value = size.width / 2;
      grabY.value = size.height / 2;
      setActiveId(id);
      setHoverId(null);
      setReadyTargetId(null);
      setHoverRect(null);
      const node = previewsRef.current.get(id) ?? null;
      setPreviewState(node ? { node, size } : null);
      measureTargets();
      onDragActiveChangeRef.current?.(true);
      void Haptics.selectionAsync().catch(() => {});
    },
    [grabX, grabY, measureTargets, pointerX, pointerY],
  );

  const moveDrag = useCallback(
    (id: string, x: number, y: number) => {
      if (activeRef.current !== id) return;
      pointerX.value = x;
      pointerY.value = y;
      const hit =
        rectsRef.current.find((rect) => rect.id !== id && rectContains(rect, x, y)) ?? null;
      const nextId = hit?.id ?? null;
      if (nextId === hoverRef.current) return;
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
      hoverRef.current = nextId;
      readyTargetRef.current = null;
      setHoverId(nextId);
      setReadyTargetId(null);
      setHoverRect(hit);
      if (!nextId) return;
      if (hoverHoldMs === 0) {
        readyTargetRef.current = nextId;
        setReadyTargetId(nextId);
      } else {
        hoverTimerRef.current = setTimeout(() => {
          if (hoverRef.current === nextId) {
            readyTargetRef.current = nextId;
            setReadyTargetId(nextId);
          }
        }, hoverHoldMs);
      }
    },
    [hoverHoldMs, pointerX, pointerY],
  );

  const finishDrag = useCallback(
    (id: string, commit: boolean) => {
      if (activeRef.current !== id) return;
      const target = hoverRef.current;
      const ready = hoverHoldMs === 0 || readyTargetRef.current === target;
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
      activeRef.current = null;
      hoverRef.current = null;
      readyTargetRef.current = null;
      rectsRef.current = [];
      suppressPressUntilRef.current = Date.now() + PRESS_SUPPRESSION_MS;
      setActiveId(null);
      setHoverId(null);
      setReadyTargetId(null);
      setHoverRect(null);
      setPreviewState(null);
      onDragActiveChangeRef.current?.(false);
      if (commit && ready && target && target !== id) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onDropRef.current(id, target);
      }
    },
    [hoverHoldMs],
  );

  const setCellNode = useCallback((id: string, node: View | null) => {
    if (node) cellNodesRef.current.set(id, node);
    else cellNodesRef.current.delete(id);
  }, []);
  const setCellSize = useCallback((id: string, size: CellSize) => {
    cellSizesRef.current.set(id, size);
  }, []);
  const setPreview = useCallback((id: string, node: ReactNode) => {
    previewsRef.current.set(id, node);
  }, []);
  const clearPreview = useCallback((id: string) => {
    previewsRef.current.delete(id);
  }, []);
  const commitDrag = useCallback((id: string) => finishDrag(id, true), [finishDrag]);
  const cancelDrag = useCallback((id: string) => finishDrag(id, false), [finishDrag]);

  const contextValue = useMemo<NativeSurfaceContextValue>(
    () => ({
      beginDrag,
      moveDrag,
      commitDrag,
      cancelDrag,
      setCellNode,
      setCellSize,
      setPreview,
      clearPreview,
      suppressPressUntilRef,
    }),
    [
      beginDrag,
      cancelDrag,
      clearPreview,
      commitDrag,
      moveDrag,
      setCellNode,
      setCellSize,
      setPreview,
    ],
  );
  const guardContextValue = useMemo(() => ({ suppressPressUntilRef }), []);

  const highlightStyle = useMemo(() => {
    if (!hoverRect) return null;
    const { x, y } = originRef.current;
    return {
      left: hoverRect.x - x,
      top: hoverRect.y - y,
      width: hoverRect.width,
      height: hoverRect.height,
    };
  }, [hoverRect]);

  return (
    <View ref={surfaceRef} style={styles.surface} collapsable={false}>
      <NativeSurfaceContext.Provider value={contextValue}>
        <LauncherDragContext.Provider value={guardContextValue}>
          {children}
        </LauncherDragContext.Provider>
      </NativeSurfaceContext.Provider>
      {highlightStyle && hoverId ? (
        <View
          pointerEvents="none"
          testID={`launcher-drop-${hoverId}`}
          style={[
            styles.dropHighlight,
            highlightStyle,
            readyTargetId === hoverId ? undefined : styles.pendingHighlight,
          ]}
        />
      ) : null}
      {activeId && previewState ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.preview,
            { width: previewState.size.width, height: previewState.size.height },
            previewStyle,
          ]}
        >
          {previewState.node}
        </Animated.View>
      ) : null}
    </View>
  );
}

export function LauncherDragCell({
  id,
  draggable = true,
  disabled = false,
  preview,
  children,
}: LauncherDragCellProps) {
  const surface = useContext(NativeSurfaceContext);
  const canDrag = draggable && !disabled && surface !== null;
  const gesture = useMemo(() => {
    if (!surface || !canDrag) return null;
    return Gesture.Pan()
      .runOnJS(true)
      .activateAfterLongPress(LONG_PRESS_MS)
      .onStart((event) => surface.beginDrag(id, event.absoluteX, event.absoluteY))
      .onUpdate((event) => surface.moveDrag(id, event.absoluteX, event.absoluteY))
      .onEnd(() => surface.commitDrag(id))
      .onFinalize(() => surface.cancelDrag(id));
  }, [canDrag, id, surface]);
  const registerNode = useCallback(
    (node: View | null) => {
      surface?.setCellNode(id, node);
    },
    [id, surface],
  );
  const registerSize = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      surface?.setCellSize(id, { width, height });
    },
    [id, surface],
  );
  useEffect(() => {
    if (!surface) return;
    surface.setPreview(id, preview ?? children);
    return () => surface.clearPreview(id);
  }, [children, id, preview, surface]);

  const cell = (
    <View ref={registerNode} onLayout={registerSize} style={styles.cell} collapsable={false}>
      {children}
    </View>
  );
  if (!gesture) return cell;
  return <GestureDetector gesture={gesture}>{cell}</GestureDetector>;
}

const styles = StyleSheet.create((theme) => ({
  surface: { position: "relative" },
  cell: { flex: 1, minWidth: 0 },
  dropHighlight: {
    position: "absolute",
    zIndex: 20,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.accentBorder,
    backgroundColor: theme.colors.accentTint,
  },
  pendingHighlight: { opacity: 0.45 },
  preview: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: 30,
    opacity: 0.9,
  },
}));
