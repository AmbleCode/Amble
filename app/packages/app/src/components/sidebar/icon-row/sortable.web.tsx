import {
  closestCenter,
  DndContext,
  MouseSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { horizontalListSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useCallback, useMemo, type ReactNode } from "react";
import type { SortableIconsProps } from "./sortable.native";

export type { SortableIconsProps };

/** A press that moves less than this is a click. */
const DRAG_DISTANCE = { activationConstraint: { distance: 6 } };

function SortableIcon({ id, children }: { id: string; children: ReactNode }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = useMemo(
    () => ({
      display: "flex",
      transform: CSS.Translate.toString(transform),
      transition,
      position: "relative" as const,
      zIndex: isDragging ? 1 : undefined,
      opacity: isDragging ? 0.8 : 1,
    }),
    [isDragging, transform, transition],
  );
  return (
    <div ref={setNodeRef} style={style} data-testid={`sidebar-icon-slot-${id}`} {...listeners}>
      {children}
    </div>
  );
}

/** The bottom row's icons, reordered by dragging one with the mouse. */
export function SortableIcons({ keys, onMove, renderIcon }: SortableIconsProps) {
  const sensors = useSensors(useSensor(MouseSensor, DRAG_DISTANCE));
  const items = useMemo(() => [...keys], [keys]);
  const handleDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      if (over && over.id !== active.id) onMove(String(active.id), String(over.id));
    },
    [onMove],
  );
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items} strategy={horizontalListSortingStrategy}>
        {items.map((key) => (
          <SortableIcon key={key} id={key}>
            {renderIcon(key)}
          </SortableIcon>
        ))}
      </SortableContext>
    </DndContext>
  );
}
