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
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  LauncherDragContext,
  type LauncherDragCellProps,
  type LauncherDragSurfaceProps,
} from "./drag.types";

interface PreviewRegistry {
  register(id: string, node: ReactNode): void;
  unregister(id: string): void;
}

const PreviewContext = createContext<PreviewRegistry | null>(null);
const SurfaceDragStateContext = createContext({
  readyTargetId: null as string | null,
  disabled: false,
});

const DRAG_ACTIVATION = {
  mouseDistance: 6,
  touchDelayMs: 220,
  touchTolerance: 8,
};

export function LauncherDragSurface({
  onDrop,
  disabled = false,
  hoverHoldMs = 0,
  onDragActiveChange,
  children,
}: LauncherDragSurfaceProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [readyTargetId, setReadyTargetId] = useState<string | null>(null);
  const readyTargetRef = useRef<string | null>(null);
  const hoverTargetRef = useRef<string | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewsRef = useRef(new Map<string, ReactNode>());
  const suppressPressUntilRef = useRef(0);
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: DRAG_ACTIVATION.mouseDistance },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: DRAG_ACTIVATION.touchDelayMs,
        tolerance: DRAG_ACTIVATION.touchTolerance,
      },
    }),
  );
  const previewRegistry = useMemo<PreviewRegistry>(
    () => ({
      register: (id, node) => {
        previewsRef.current.set(id, node);
      },
      unregister: (id) => {
        previewsRef.current.delete(id);
      },
    }),
    [],
  );
  const guardContextValue = useMemo(() => ({ suppressPressUntilRef }), []);
  const dragState = useMemo(() => ({ readyTargetId, disabled }), [readyTargetId, disabled]);

  useEffect(() => {
    onDragActiveChange?.(activeId !== null);
  }, [activeId, onDragActiveChange]);

  const clearHover = useCallback(() => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = null;
    hoverTargetRef.current = null;
    readyTargetRef.current = null;
    setReadyTargetId(null);
  }, []);
  useEffect(
    () => () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    },
    [],
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      clearHover();
      setActiveId(String(event.active.id));
    },
    [clearHover],
  );

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const target = event.over ? String(event.over.id) : null;
      if (target === hoverTargetRef.current) return;
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
      hoverTargetRef.current = target;
      readyTargetRef.current = null;
      setReadyTargetId(null);
      if (!target || target === String(event.active.id)) return;
      if (hoverHoldMs === 0) {
        readyTargetRef.current = target;
        setReadyTargetId(target);
        return;
      }
      hoverTimerRef.current = setTimeout(() => {
        readyTargetRef.current = target;
        setReadyTargetId(target);
      }, hoverHoldMs);
    },
    [hoverHoldMs],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const source = String(event.active.id);
      const target = event.over ? String(event.over.id) : null;
      const ready = hoverHoldMs === 0 || readyTargetRef.current === target;
      clearHover();
      setActiveId(null);
      suppressPressUntilRef.current = Date.now() + 250;
      if (!target || target === source || !ready) return;
      onDrop(source, target);
    },
    [clearHover, hoverHoldMs, onDrop],
  );

  const handleDragCancel = useCallback(() => {
    clearHover();
    setActiveId(null);
    suppressPressUntilRef.current = Date.now() + 250;
  }, [clearHover]);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <LauncherDragContext.Provider value={guardContextValue}>
        <PreviewContext.Provider value={previewRegistry}>
          <SurfaceDragStateContext.Provider value={dragState}>
            <div style={surfaceStyle}>
              {children}
              {activeId ? (
                <DragOverlay dropAnimation={null}>
                  <div style={previewStyle}>{previewsRef.current.get(activeId) ?? null}</div>
                </DragOverlay>
              ) : null}
            </div>
          </SurfaceDragStateContext.Provider>
        </PreviewContext.Provider>
      </LauncherDragContext.Provider>
    </DndContext>
  );
}

export function LauncherDragCell({
  id,
  draggable = true,
  disabled = false,
  preview,
  children,
}: LauncherDragCellProps) {
  const previewRegistry = useContext(PreviewContext);
  const { readyTargetId, disabled: surfaceDisabled } = useContext(SurfaceDragStateContext);
  const canDrag = draggable && !disabled && !surfaceDisabled;
  const {
    setNodeRef: setDraggableNode,
    listeners,
    isDragging,
  } = useDraggable({
    id,
    disabled: !canDrag,
  });
  const { setNodeRef: setDroppableNode, isOver } = useDroppable({
    id,
    disabled: disabled || surfaceDisabled,
  });
  const setNodeRef = useCallback(
    (node: unknown) => {
      setDraggableNode(node as HTMLElement | null);
      setDroppableNode(node as HTMLElement | null);
    },
    [setDraggableNode, setDroppableNode],
  );

  useEffect(() => {
    previewRegistry?.register(id, preview ?? children);
    return () => previewRegistry?.unregister(id);
  }, [children, id, preview, previewRegistry]);

  return (
    <div
      ref={setNodeRef}
      style={cellStyle}
      {...(canDrag ? listeners : undefined)}
      data-launcher-cell={id}
      data-drop-ready={isOver && readyTargetId === id ? "true" : "false"}
    >
      {children}
      {isOver && !isDragging ? (
        <View
          pointerEvents="none"
          style={[styles.dropHighlight, readyTargetId === id ? undefined : styles.pendingHighlight]}
          testID={`launcher-drop-${id}`}
        />
      ) : null}
    </div>
  );
}

const surfaceStyle: React.CSSProperties = { position: "relative", width: "100%" };
const cellStyle: React.CSSProperties = { flex: 1, minWidth: 0, position: "relative" };
const previewStyle: React.CSSProperties = {
  width: "100%",
  height: "100%",
  opacity: 0.85,
};

const styles = StyleSheet.create((theme) => ({
  dropHighlight: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.accentBorder,
    backgroundColor: theme.colors.accentTint,
  },
  pendingHighlight: { opacity: 0.45 },
}));
