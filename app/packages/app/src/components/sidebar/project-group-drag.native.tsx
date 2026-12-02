import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import Animated, {
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import type { DraggableListDragHandleProps } from "@/components/draggable-list.types";
import type { ProjectDropPlacement } from "./project-group-drop";
import {
  projectDropFeedback,
  type ProjectDragItem,
  type ProjectDropFeedback,
} from "./project-group-drag-feedback";
import { ProjectGroupDropHint } from "./project-group-drop-hint";
import {
  resolveNativeProjectDragHover,
  type ProjectDragTargetRect,
} from "./project-group-drag-target";
import type {
  ProjectGroupDragCellProps,
  ProjectGroupDragSurfaceProps,
} from "./project-group-drag.types";

const LONG_PRESS_MS = 300;
const GROUP_HOVER_MS = 360;
const SCROLL_EDGE_PX = 44;
const SCROLL_STEP_PX = 12;

interface Hover {
  id: string;
  placement: ProjectDropPlacement;
  rect: ProjectDragTargetRect;
  ready: boolean;
  feedback: ProjectDropFeedback;
}

interface NativeDragSurface {
  enabled: boolean;
  begin(id: string, x: number, y: number): void;
  move(id: string, x: number, y: number): void;
  end(id: string): void;
  cancel(id: string): void;
  register(item: ProjectDragItem, node: View | null): void;
  simultaneousGestureRef: ProjectGroupDragSurfaceProps["simultaneousGestureRef"];
}

const DragContext = createContext<NativeDragSurface | null>(null);
const settledLayout = LinearTransition.duration(180).reduceMotion(ReduceMotion.System);

export function ProjectGroupDragSurface({
  children,
  onDrop,
  enabled = true,
  simultaneousGestureRef,
  nativeViewportRef,
  onNativeDragBegin,
  onNativeScrollBy,
}: ProjectGroupDragSurfaceProps) {
  const surfaceRef = useRef<View>(null);
  const nodesRef = useRef(new Map<string, View>());
  const itemsRef = useRef(new Map<string, ProjectDragItem>());
  const rectsRef = useRef<ProjectDragTargetRect[]>([]);
  const pointerRef = useRef({ x: 0, y: 0 });
  const activeRef = useRef<string | null>(null);
  const hoverRef = useRef<Hover | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const measurementRef = useRef(0);
  const viewportRef = useRef({ top: 0, bottom: 0 });
  const layoutYRef = useRef(0);
  const scrollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrollDirectionRef = useRef(0);
  const onScrollByRef = useRef(onNativeScrollBy);
  onScrollByRef.current = onNativeScrollBy;
  const onDragBeginRef = useRef(onNativeDragBegin);
  onDragBeginRef.current = onNativeDragBegin;
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  const handleSurfaceLayout = useCallback((event: LayoutChangeEvent) => {
    layoutYRef.current = event.nativeEvent.layout.y;
  }, []);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const pointerX = useSharedValue(0);
  const pointerY = useSharedValue(0);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const previewStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: pointerX.value - originX.value - 110 },
      { translateY: pointerY.value - originY.value - 20 },
    ],
  }));

  const clearHover = useCallback(() => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = null;
    hoverRef.current = null;
    setHover(null);
  }, []);
  const updateHover = useCallback(
    (sourceId: string, x: number, y: number) => {
      const hit = resolveNativeProjectDragHover(rectsRef.current, sourceId, x, y);
      const current = hoverRef.current;
      if (hit?.id === current?.id && hit?.placement === current?.placement) return;
      clearHover();
      if (!hit) return;
      const source = itemsRef.current.get(sourceId);
      const target = itemsRef.current.get(hit.id);
      if (!source || !target) return;
      const feedback = projectDropFeedback(
        source,
        target,
        hit.placement,
        hit.placement !== "center",
      );
      if (!feedback) return;
      const next: Hover = { ...hit, ready: hit.placement !== "center", feedback };
      hoverRef.current = next;
      setHover(next);
      if (hit.placement === "center") {
        hoverTimerRef.current = setTimeout(() => {
          if (hoverRef.current !== next || activeRef.current !== sourceId) return;
          const armed = { ...next, ready: true, feedback: { ...next.feedback, ready: true } };
          hoverRef.current = armed;
          setHover(armed);
        }, GROUP_HOVER_MS);
      }
    },
    [clearHover],
  );
  const measureTargets = useCallback(
    (sourceId: string) => {
      const measurement = ++measurementRef.current;
      rectsRef.current = [];
      surfaceRef.current?.measureInWindow((x, y) => {
        if (measurement !== measurementRef.current || activeRef.current !== sourceId) return;
        originX.value = x;
        originY.value = y;
        setOrigin({ x, y });
      });
      for (const [id, node] of nodesRef.current) {
        node.measureInWindow((x, y, width, height) => {
          if (measurement !== measurementRef.current || activeRef.current !== sourceId) return;
          rectsRef.current = [
            ...rectsRef.current.filter((rect) => rect.id !== id),
            { id, x, y, width, height },
          ];
          updateHover(sourceId, pointerRef.current.x, pointerRef.current.y);
        });
      }
    },
    [originX, originY, updateHover],
  );
  const stopAutoScroll = useCallback(() => {
    scrollDirectionRef.current = 0;
    if (scrollTimerRef.current) clearInterval(scrollTimerRef.current);
    scrollTimerRef.current = null;
  }, []);
  const updateAutoScroll = useCallback(
    (id: string, y: number) => {
      const { top, bottom } = viewportRef.current;
      let direction = 0;
      if (onScrollByRef.current && bottom > top && y >= top - 20 && y <= bottom + 20) {
        if (y < top + SCROLL_EDGE_PX) direction = -1;
        else if (y > bottom - SCROLL_EDGE_PX) direction = 1;
      }
      if (direction === scrollDirectionRef.current) return;
      stopAutoScroll();
      if (!direction) return;
      scrollDirectionRef.current = direction;
      scrollTimerRef.current = setInterval(() => {
        if (activeRef.current !== id) return stopAutoScroll();
        if (!onScrollByRef.current?.(direction * SCROLL_STEP_PX)) return stopAutoScroll();
        requestAnimationFrame(() => measureTargets(id));
      }, 50);
    },
    [measureTargets, stopAutoScroll],
  );
  const begin = useCallback(
    (id: string, x: number, y: number) => {
      if (!enabled || activeRef.current) return;
      activeRef.current = id;
      pointerRef.current = { x, y };
      pointerX.value = x;
      pointerY.value = y;
      clearHover();
      setActiveId(id);
      nativeViewportRef?.current?.measureInWindow((_x, top, _width, height) => {
        if (activeRef.current !== id) return;
        viewportRef.current = { top, bottom: top + height };
        surfaceRef.current?.measureInWindow((_sx, surfaceY) => {
          if (activeRef.current !== id) return;
          onDragBeginRef.current?.(Math.max(0, top + layoutYRef.current - surfaceY));
        });
      });
      measureTargets(id);
    },
    [clearHover, enabled, measureTargets, nativeViewportRef, pointerX, pointerY],
  );
  const move = useCallback(
    (id: string, x: number, y: number) => {
      if (activeRef.current !== id) return;
      pointerRef.current = { x, y };
      pointerX.value = x;
      pointerY.value = y;
      updateHover(id, x, y);
      updateAutoScroll(id, y);
    },
    [pointerX, pointerY, updateAutoScroll, updateHover],
  );
  const finish = useCallback(
    (id: string, commit: boolean) => {
      if (activeRef.current !== id) return;
      const accepted = hoverRef.current;
      activeRef.current = null;
      measurementRef.current++;
      clearHover();
      stopAutoScroll();
      setActiveId(null);
      if (commit && accepted?.ready && accepted.id !== id)
        onDropRef.current(id, accepted.id, accepted.placement);
    },
    [clearHover, stopAutoScroll],
  );
  const end = useCallback((id: string) => finish(id, true), [finish]);
  const cancel = useCallback((id: string) => finish(id, false), [finish]);
  const register = useCallback((item: ProjectDragItem, node: View | null) => {
    const { id } = item;
    if (node) {
      nodesRef.current.set(id, node);
      itemsRef.current.set(id, item);
    } else {
      nodesRef.current.delete(id);
      itemsRef.current.delete(id);
    }
  }, []);
  useEffect(() => {
    if (!enabled && activeRef.current) finish(activeRef.current, false);
  }, [enabled, finish]);
  useEffect(
    () => () => {
      measurementRef.current++;
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      if (scrollTimerRef.current) clearInterval(scrollTimerRef.current);
    },
    [],
  );
  const context = useMemo<NativeDragSurface>(
    () => ({
      enabled,
      begin,
      move,
      end,
      cancel,
      register,
      simultaneousGestureRef,
    }),
    [begin, cancel, enabled, end, move, register, simultaneousGestureRef],
  );
  const highlightStyle = hover
    ? {
        left: hover.rect.x - origin.x,
        top: hover.rect.y - origin.y + (hover.placement === "after" ? hover.rect.height - 3 : 0),
        width: hover.rect.width,
        height: hover.placement === "center" ? hover.rect.height : 3,
      }
    : null;
  return (
    <View
      ref={surfaceRef}
      collapsable={false}
      style={styles.surface}
      onLayout={handleSurfaceLayout}
    >
      <DragContext.Provider value={context}>{children}</DragContext.Provider>
      {hover && highlightStyle ? (
        <View
          pointerEvents="none"
          testID={`sidebar-project-drop-${hover.id}`}
          style={[
            styles.highlight,
            highlightStyle,
            hover.placement === "center" ? styles.center : styles.edge,
            hover.ready ? undefined : styles.pending,
          ]}
        >
          <ProjectGroupDropHint feedback={hover.feedback} />
        </View>
      ) : null}
      {activeId ? (
        <Animated.View pointerEvents="none" style={[styles.preview, previewStyle]}>
          <Text numberOfLines={1} style={styles.previewText}>
            {itemsRef.current.get(activeId)?.label ?? "Project"}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

export function ProjectGroupDragCell({
  id,
  label,
  groupId,
  groupLabel,
  children,
}: ProjectGroupDragCellProps) {
  const surface = useContext(DragContext);
  const gesture = useMemo(() => {
    if (!surface) return null;
    const pan = Gesture.Pan()
      .runOnJS(true)
      .enabled(surface.enabled)
      .activateAfterLongPress(LONG_PRESS_MS)
      .onStart((event) => surface.begin(id, event.absoluteX, event.absoluteY))
      .onUpdate((event) => surface.move(id, event.absoluteX, event.absoluteY))
      .onEnd(() => surface.end(id))
      .onFinalize(() => surface.cancel(id));
    const parent = surface.simultaneousGestureRef?.current;
    if (parent) pan.simultaneousWithExternalGesture(parent);
    return pan;
  }, [id, surface]);
  const register = useCallback(
    (node: View | null) => surface?.register({ id, label, groupId, groupLabel }, node),
    [id, label, groupId, groupLabel, surface],
  );
  const handle = useMemo<DraggableListDragHandleProps>(
    () => (gesture ? { nativeGesture: gesture } : {}),
    [gesture],
  );
  return (
    <Animated.View
      ref={register}
      collapsable={false}
      layout={settledLayout}
      style={styles.cell}
      testID={`sidebar-project-drag-cell-${id}`}
    >
      {children(handle)}
    </Animated.View>
  );
}

const styles = StyleSheet.create((theme) => ({
  surface: { position: "relative", width: "100%" },
  cell: { width: "100%" },
  highlight: { position: "absolute", zIndex: 40 },
  center: {
    borderWidth: 2,
    borderRadius: theme.borderRadius.lg,
    borderColor: theme.colors.accentBorder,
    backgroundColor: theme.colors.accentTint,
  },
  edge: { backgroundColor: theme.colors.accentBorder },
  pending: { borderStyle: "dashed" },
  preview: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: 30,
    width: 220,
    height: 40,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.accentBorder,
    backgroundColor: theme.colors.surface2,
    opacity: 0.92,
  },
  previewText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
