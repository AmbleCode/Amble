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
  canGroupProjects,
  projectDropFeedback,
  type ProjectDragItem,
  type ProjectDropFeedback,
} from "./project-group-drag-feedback";
import {
  ProjectDragPreview,
  ProjectDropAnnouncement,
  ProjectDropIndicatorMark,
} from "./project-group-drop-indicator";
import { projectDropPlacementAt } from "./project-group-drag-target";
import type {
  ProjectGroupDragCellProps,
  ProjectGroupDragSurfaceProps,
} from "./project-group-drag.types";

const GROUP_HOVER_MS = 360;
// The preview's height plus clearance for a line just above the pointer.
const PREVIEW_LIFT = 48;
interface Hover {
  id: string;
  placement: ProjectDropPlacement;
  ready: boolean;
  feedback: ProjectDropFeedback;
}
const DragVisualContext = createContext<{ hover: Hover | null; activeId: string | null }>({
  hover: null,
  activeId: null,
});

/** `pointer` is where the pointer is on screen; a keyboard drag has none and uses the dragged row. */
function dropPlacement(event: DragMoveEvent, pointer: number | null): ProjectDropPlacement {
  const translated = event.active.rect.current.translated;
  const y = pointer ?? (translated ? translated.top + translated.height / 2 : null);
  if (y === null || !event.over) return "center";
  const source = event.active.data.current?.item as ProjectDragItem | undefined;
  const target = event.over.data.current?.item as ProjectDragItem | undefined;
  const { top, height } = event.over.rect;
  return projectDropPlacementAt(
    String(event.over.id),
    y - top,
    height,
    !source || !target || canGroupProjects(source, target),
  );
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
  // dnd-kit's `delta` adds the scroll distance on top of a pointer that did not move, so the screen
  // position is taken from collision detection, which is also what picks the row under it.
  const pointerRef = useRef<number | null>(null);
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
      const placement = dropPlacement(event, pointerRef.current);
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
  const collisionDetection = useCallback<CollisionDetection>((args) => {
    pointerRef.current = args.pointerCoordinates?.y ?? null;
    return (args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args)).filter(
      (hit) => hit.id !== args.active.id,
    );
  }, []);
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
        <ProjectDropAnnouncement feedback={hover?.feedback ?? null} />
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
  const isActive = activeId === id;
  const reducedMotion = prefersReducedMotion();
  // The cell that draws the indicator sits above its neighbours, since a line straddles an edge.
  const indicator = hover?.feedback.indicator;
  const drawn = indicator?.anchorId === id ? indicator : null;
  let zIndex = isActive ? 20 : undefined;
  if (drawn) zIndex = 30;
  const style = useMemo<CSSProperties>(() => ({ position: "relative", zIndex }), [zIndex]);
  const contentStyle = useMemo<CSSProperties>(
    () => ({
      opacity: isActive ? 0.45 : 1,
      transition: reducedMotion ? undefined : "opacity 140ms ease",
    }),
    [isActive, reducedMotion],
  );
  // The row stays put until release; only this preview of it follows the drag. It rides above the
  // pointer so it never covers the line being aimed.
  const previewStyle = useMemo<CSSProperties | null>(
    () =>
      isActive && transform
        ? {
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            pointerEvents: "none",
            transform: `translate3d(${transform.x}px, ${transform.y - PREVIEW_LIFT}px, 0)`,
          }
        : null,
    [isActive, transform],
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
      <div style={contentStyle}>{children(dragHandleProps)}</div>
      {drawn ? <ProjectDropIndicatorMark indicator={drawn} ready={Boolean(hover?.ready)} /> : null}
      {previewStyle ? (
        <div style={previewStyle}>
          <ProjectDragPreview label={label} />
        </div>
      ) : null}
    </div>
  );
}
