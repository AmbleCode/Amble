import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import type { DraggableListDragHandleProps } from "@/components/draggable-list.types";
import type { ProjectDropPlacement } from "./project-group-drop";
import {
  projectDropFeedback,
  type ProjectDragItem,
  type ProjectDropFeedback,
} from "./project-group-drag-feedback";
import { ProjectGroupDropHint } from "./project-group-drop-hint";
import type {
  ProjectGroupDragCellProps,
  ProjectGroupDragSurfaceProps,
} from "./project-group-drag.types";

const GROUP_HOVER_MS = 360;
interface Hover {
  id: string;
  placement: ProjectDropPlacement;
  ready: boolean;
  height: number;
  feedback: ProjectDropFeedback;
}
const DragVisualContext = createContext<{ hover: Hover | null; activeId: string | null }>({
  hover: null,
  activeId: null,
});

function pointerY(event: DragMoveEvent): number | null {
  const start = event.activatorEvent;
  if (start instanceof MouseEvent) return start.clientY + event.delta.y;
  if (start instanceof TouchEvent) {
    const touch = start.touches[0] ?? start.changedTouches[0];
    return touch ? touch.clientY + event.delta.y : null;
  }
  const translated = event.active.rect.current.translated;
  return translated ? translated.top + translated.height / 2 : null;
}

function dropPlacement(event: DragMoveEvent): ProjectDropPlacement {
  const y = pointerY(event);
  if (y === null || !event.over) return "center";
  const { top, height } = event.over.rect;
  if (y < top + height * 0.28) return "before";
  if (y > top + height * 0.72) return "after";
  return "center";
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

const PROJECT_DRAG_SELECTOR = '[data-testid^="sidebar-project-drag-cell-"]';

function measureCells(container: HTMLElement | null): Map<string, DOMRect> {
  const positions = new Map<string, DOMRect>();
  for (const cell of container?.querySelectorAll<HTMLElement>(PROJECT_DRAG_SELECTOR) ?? []) {
    const id = cell.dataset.testid;
    if (id) positions.set(id, cell.getBoundingClientRect());
  }
  return positions;
}

function animateSettledCells(container: HTMLElement | null, before: Map<string, DOMRect>) {
  if (!container || prefersReducedMotion()) return;
  const animatedContainers = new Set<HTMLElement>();
  for (const cell of container.querySelectorAll<HTMLElement>(PROJECT_DRAG_SELECTOR)) {
    if (!cell.animate) continue;
    const ancestor = cell.parentElement?.closest<HTMLElement>(PROJECT_DRAG_SELECTOR);
    if (ancestor && animatedContainers.has(ancestor)) continue;
    const previous = cell.dataset.testid ? before.get(cell.dataset.testid) : undefined;
    if (!previous) {
      cell.animate(
        [
          { opacity: 0, transform: "scale(0.98)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        {
          duration: 170,
          easing: "ease-out",
        },
      );
      animatedContainers.add(cell);
      continue;
    }
    const current = cell.getBoundingClientRect();
    const dx = previous.left - current.left;
    const dy = previous.top - current.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    cell.animate(
      [{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
      { duration: 180, easing: "ease-out" },
    );
    animatedContainers.add(cell);
  }
}

export function ProjectGroupDragSurface({ children, onDrop }: ProjectGroupDragSurfaceProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const hoverRef = useRef<Hover | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const clearHover = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    hoverRef.current = null;
    setHover(null);
  }, []);
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );
  const updateHover = useCallback(
    (event: DragMoveEvent) => {
      const id = event.over ? String(event.over.id) : null;
      const placement = dropPlacement(event);
      const current = hoverRef.current;
      if (current?.id === id && current.placement === placement) return;
      clearHover();
      if (!id || id === String(event.active.id)) return;
      const source = event.active.data.current?.item as ProjectDragItem | undefined;
      const target = event.over?.data.current?.item as ProjectDragItem | undefined;
      if (!source || !target) return;
      const feedback = projectDropFeedback(source, target, placement, placement !== "center");
      if (!feedback) return;
      const next: Hover = {
        id,
        placement,
        ready: placement !== "center",
        height: event.over?.rect.height ?? 0,
        feedback,
      };
      hoverRef.current = next;
      setHover(next);
      if (placement === "center") {
        timerRef.current = setTimeout(() => {
          if (hoverRef.current !== next) return;
          const armed = { ...next, ready: true, feedback: { ...next.feedback, ready: true } };
          hoverRef.current = armed;
          setHover(armed);
        }, GROUP_HOVER_MS);
      }
    },
    [clearHover],
  );
  const handleEnd = useCallback(
    (sourceId: string, targetId: string | null) => {
      const accepted = hoverRef.current;
      clearHover();
      setActiveId(null);
      if (!targetId || !accepted?.ready || accepted.id !== targetId || sourceId === targetId)
        return;
      const before = prefersReducedMotion() ? null : measureCells(surfaceRef.current);
      flushSync(() => onDrop(sourceId, targetId, accepted.placement));
      if (before) animateSettledCells(surfaceRef.current, before);
    },
    [clearHover, onDrop],
  );
  const collisionDetection = useCallback<CollisionDetection>(
    (args) =>
      (args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args)).filter(
        (hit) => hit.id !== args.active.id,
      ),
    [],
  );
  const handleStart = useCallback(
    (event: DragStartEvent) => {
      clearHover();
      setActiveId(String(event.active.id));
    },
    [clearHover],
  );
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      handleEnd(String(event.active.id), event.over ? String(event.over.id) : null);
    },
    [handleEnd],
  );
  const handleCancel = useCallback(() => {
    clearHover();
    setActiveId(null);
  }, [clearHover]);
  const visual = useMemo(() => ({ hover, activeId }), [hover, activeId]);
  const constrainToPanel = useCallback<Modifier>(({ transform, draggingNodeRect }) => {
    const bounds = surfaceRef.current?.getBoundingClientRect();
    if (!bounds || !draggingNodeRect) return transform;
    // Keep nested projects inside the whole project panel, not their current group.
    // Vertical movement remains free for reordering, grouping and edge auto-scroll.
    const left = bounds.left - draggingNodeRect.left;
    const right = Math.max(left, bounds.right - draggingNodeRect.right);
    return { ...transform, x: Math.min(right, Math.max(left, transform.x)) };
  }, []);
  const modifiers = useMemo(() => [constrainToPanel], [constrainToPanel]);
  return (
    <DndContext
      sensors={sensors}
      modifiers={modifiers}
      collisionDetection={collisionDetection}
      autoScroll
      onDragStart={handleStart}
      onDragMove={updateHover}
      onDragOver={updateHover}
      onDragEnd={handleDragEnd}
      onDragCancel={handleCancel}
    >
      <DragVisualContext.Provider value={visual}>
        <div ref={surfaceRef}>{children}</div>
      </DragVisualContext.Provider>
    </DndContext>
  );
}

export function ProjectGroupDragCell({
  id,
  label,
  groupId,
  groupLabel,
  children,
}: ProjectGroupDragCellProps) {
  const { hover, activeId } = useContext(DragVisualContext);
  const item = useMemo(
    () => ({ id, label, groupId, groupLabel }),
    [id, label, groupId, groupLabel],
  );
  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    setActivatorNodeRef,
    transform,
  } = useDraggable({ id, data: { item } });
  const { setNodeRef: setDropRef } = useDroppable({ id, data: { item } });
  const setNodeRef = useCallback(
    (node: HTMLElement | null) => {
      setDragRef(node);
      setActivatorNodeRef(node);
    },
    [setActivatorNodeRef, setDragRef],
  );
  const setHandleRef = useCallback(
    (node: unknown) => {
      setDropRef(node as HTMLElement | null);
    },
    [setDropRef],
  );
  const isTarget = hover?.id === id;
  const reducedMotion = prefersReducedMotion();
  let zIndex = activeId === id ? 20 : undefined;
  if (isTarget) zIndex = 30;
  const style = useMemo<CSSProperties>(
    () => ({
      position: "relative",
      transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
      zIndex,
      opacity: activeId === id ? 0.35 : 1,
      transition: reducedMotion ? undefined : "opacity 140ms ease",
    }),
    [activeId, id, reducedMotion, transform, zIndex],
  );
  const dragHandleProps = useMemo<DraggableListDragHandleProps>(
    () => ({
      attributes: attributes as unknown as Record<string, unknown>,
      listeners: listeners as unknown as Record<string, unknown>,
      setActivatorNodeRef: setHandleRef,
    }),
    [attributes, listeners, setHandleRef],
  );
  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const listener = listeners?.onKeyDown;
      if (typeof listener === "function") listener(event);
    },
    [listeners],
  );
  const indicatorStyle = useMemo(() => {
    if (!isTarget || !hover) return undefined;
    if (hover.placement === "center") return { height: hover.height };
    if (hover.placement === "after") return { top: hover.height - 3 };
    return undefined;
  }, [hover, isTarget]);
  let placementStyle: StyleProp<ViewStyle> = styles.after;
  if (hover?.placement === "center") placementStyle = styles.center;
  if (hover?.placement === "before") placementStyle = styles.before;
  return (
    <div
      ref={setNodeRef}
      style={style}
      role="button"
      tabIndex={0}
      aria-label={`Move ${label}`}
      aria-description="Press Space to pick up, arrow keys to move, Space to drop, or Escape to cancel. Hold over a row to group; use its top or bottom edge to reorder."
      onKeyDown={handleKeyDown}
      data-testid={`sidebar-project-drag-cell-${id}`}
      data-drag-active={activeId === id ? "true" : "false"}
      data-drop-placement={isTarget ? hover.placement : "none"}
      data-drop-ready={isTarget && hover.ready ? "true" : "false"}
    >
      {children(dragHandleProps)}
      {isTarget ? (
        <View
          pointerEvents="none"
          style={[
            styles.highlight,
            placementStyle,
            hover.ready ? undefined : styles.pending,
            indicatorStyle,
          ]}
          testID={`sidebar-project-drop-${id}`}
        >
          <ProjectGroupDropHint feedback={hover.feedback} />
        </View>
      ) : null}
    </div>
  );
}

const styles = StyleSheet.create((theme) => ({
  highlight: { position: "absolute", left: 0, right: 0, zIndex: 10 },
  center: {
    top: 0,
    borderWidth: 2,
    borderRadius: theme.borderRadius.lg,
    borderColor: theme.colors.accentBorder,
    backgroundColor: theme.colors.accentTint,
    alignItems: "center",
    justifyContent: "center",
  },
  before: { top: 0, height: 3, backgroundColor: theme.colors.accentBorder },
  after: { height: 3, backgroundColor: theme.colors.accentBorder },
  pending: { borderStyle: "dashed" },
}));
