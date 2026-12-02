import { useCallback, type ReactElement } from "react";
import { View } from "react-native";
import { DraggableList, type DraggableRenderItemInfo } from "@/components/draggable-list";
import { isWeb } from "@/constants/platform";
import { RoutingRow } from "./routing-row";
import type { RoutingRowModel } from "./types";

export interface RoutingListProps {
  rows: RoutingRowModel[];
  nowMs: number;
  compact: boolean;
  onMove: (id: string, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onModeChange: (id: string, modeId: string | null) => void;
  onAcceptDefaultModeChange: (id: string, accept: boolean) => void;
  onReorder: (orderedIds: string[]) => void;
}

const keyOf = (row: RoutingRowModel) => row.entry.id;

/**
 * The ordered list. Pointer dragging uses the shared web list through a grip handle; touch and
 * keyboard reorder through each row's Move up and Move down, which every platform keeps. Native
 * drag is left out because this list sits inside the settings scroller.
 */
export function RoutingList({
  rows,
  nowMs,
  compact,
  onMove,
  onRemove,
  onToggle,
  onModeChange,
  onAcceptDefaultModeChange,
  onReorder,
}: RoutingListProps) {
  const dragEnabled = isWeb && !compact;
  const handleDragEnd = useCallback(
    (ordered: RoutingRowModel[]) => onReorder(ordered.map(keyOf)),
    [onReorder],
  );
  const renderDraggable = useCallback(
    ({ item, index, dragHandleProps }: DraggableRenderItemInfo<RoutingRowModel>): ReactElement => (
      <RoutingRow
        row={item}
        index={index}
        count={rows.length}
        nowMs={nowMs}
        compact={compact}
        onMove={onMove}
        onRemove={onRemove}
        onToggle={onToggle}
        onModeChange={onModeChange}
        onAcceptDefaultModeChange={onAcceptDefaultModeChange}
        dragHandleProps={dragHandleProps}
      />
    ),
    [
      compact,
      nowMs,
      onMove,
      onRemove,
      onToggle,
      onModeChange,
      onAcceptDefaultModeChange,
      rows.length,
    ],
  );

  if (dragEnabled) {
    return (
      <DraggableList
        data={rows}
        keyExtractor={keyOf}
        renderItem={renderDraggable}
        onDragEnd={handleDragEnd}
        useDragHandle
        scrollEnabled={false}
        testID="amble-routing-list"
      />
    );
  }
  return (
    <View testID="amble-routing-list">
      {rows.map((row, index) => (
        <RoutingRow
          key={row.entry.id}
          row={row}
          index={index}
          count={rows.length}
          nowMs={nowMs}
          compact={compact}
          onMove={onMove}
          onRemove={onRemove}
          onToggle={onToggle}
          onModeChange={onModeChange}
          onAcceptDefaultModeChange={onAcceptDefaultModeChange}
        />
      ))}
    </View>
  );
}
