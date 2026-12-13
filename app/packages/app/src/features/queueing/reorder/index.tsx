import { useCallback, useMemo, useState, type ReactElement } from "react";
import { View, type AccessibilityActionEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { GripVertical } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  DraggableList,
  DraggableListHandle,
  type DraggableRenderItemInfo,
} from "@/components/draggable-list";
import { extraMutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import { isNative } from "@/constants/platform";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";

const ThemedGripVertical = withUnistyles(GripVertical);
const GRIP_SIZE = 14;

/** Where a queued row sits among the rows it can be reordered with. */
export interface QueuePlace {
  position: number;
  count: number;
  /** Moves the row one place earlier (-1) or later (1). */
  step: (offset: -1 | 1) => void;
}

/** The id a row goes in front of to move by `offset`, null for last, or undefined at an end. */
export function stepTarget(
  ids: readonly string[],
  id: string,
  offset: -1 | 1,
): string | null | undefined {
  const from = ids.indexOf(id);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= ids.length) return undefined;
  return ids[offset < 0 ? to : to + 1] ?? null;
}

const keyOf = (row: { id: string }) => row.id;

/** Queued rows that reorder by their grip, with the list the sidebar's workspaces use. */
export function QueueReorderList<T extends { id: string }>({
  rows,
  renderRow,
  onMove,
  nestable = false,
}: {
  rows: readonly T[];
  renderRow: (row: T, place: QueuePlace, isDragging: boolean) => ReactElement;
  /** Puts `id` in front of `beforeId`, or last when null. Resolves false if it did not move. */
  onMove: (id: string, beforeId: string | null) => Promise<boolean> | boolean;
  /** Set inside a `QueueScroll`, which a drag past its edge then scrolls. */
  nestable?: boolean;
}): ReactElement {
  const data = useMemo(() => [...rows], [rows]);
  // The list holds a dropped order until the rows change. A refused move changes nothing, so the
  // list is built again to show the order that stands.
  const [refusals, setRefusals] = useState(0);
  const move = useCallback(
    async (id: string, beforeId: string | null) => {
      if (!(await onMove(id, beforeId))) setRefusals((count) => count + 1);
    },
    [onMove],
  );
  const handleDragEnd = useCallback(
    (next: T[], movedId: string) => {
      const at = next.findIndex((row) => row.id === movedId);
      void move(movedId, next[at + 1]?.id ?? null);
    },
    [move],
  );
  const renderItem = useCallback(
    ({ item, index, isActive }: DraggableRenderItemInfo<T>) =>
      renderRow(
        item,
        {
          position: index,
          count: data.length,
          step: (offset) => {
            const target = stepTarget(data.map(keyOf), item.id, offset);
            if (target !== undefined) void move(item.id, target);
          },
        },
        isActive,
      ),
    [data, move, renderRow],
  );
  return (
    <DraggableList
      key={refusals}
      data={data}
      keyExtractor={keyOf}
      renderItem={renderItem}
      onDragEnd={handleDragEnd}
      extraData={renderItem}
      contentContainerStyle={styles.rows}
      containerStyle={styles.list}
      scrollEnabled={false}
      nestable={nestable}
      useDragHandle
    />
  );
}

/**
 * The grip in a queued row's leading padding. It shows while the row is hovered, focused or
 * dragged, and always where there is no hover. Web reorders by keyboard through it; a native
 * screen reader, which cannot hold and drag, gets Move up and Move down actions.
 */
export function QueueGrip({ place, revealed }: { place: QueuePlace; revealed: boolean }) {
  const { t } = useTranslation();
  const revealsWithoutHover = useRevealsWithoutHover();
  const { position, count, step } = place;
  const label = t("heldQueue.reorder", { position: position + 1, count });
  const actions = useMemo(
    () => [
      ...(position > 0 ? [{ name: "moveUp", label: t("heldQueue.moveUp") }] : []),
      ...(position < count - 1 ? [{ name: "moveDown", label: t("heldQueue.moveDown") }] : []),
    ],
    [count, position, t],
  );
  const handleAction = useCallback(
    (event: AccessibilityActionEvent) => step(event.nativeEvent.actionName === "moveUp" ? -1 : 1),
    [step],
  );
  const icon = <ThemedGripVertical size={GRIP_SIZE} uniProps={extraMutedIconColorMapping} />;
  return (
    <DraggableListHandle
      accessibilityLabel={label}
      style={revealed || revealsWithoutHover ? styles.grip : styles.gripHidden}
      testID="queue-reorder-handle"
    >
      {isNative ? (
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityActions={actions}
          onAccessibilityAction={handleAction}
          style={styles.target}
        >
          {icon}
        </View>
      ) : (
        icon
      )}
    </DraggableListHandle>
  );
}

const styles = StyleSheet.create((theme) => {
  const grip = {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: theme.spacing[4],
    alignItems: "center",
    justifyContent: "center",
  } as const;
  return {
    grip,
    gripHidden: { ...grip, opacity: 0 },
    target: { flex: 1, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
    list: { flexGrow: 0 },
    rows: { gap: theme.spacing[2] },
  };
});
