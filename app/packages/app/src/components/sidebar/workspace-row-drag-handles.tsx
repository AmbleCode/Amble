import { memo, useCallback, useEffect, useRef, type Ref } from "react";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import GripVertical from "lucide-react-native/icons/grip-vertical";
import type { DraggableListDragHandleProps } from "@/components/draggable-list.types";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";
import { isWeb } from "@/constants/platform";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import type { Theme } from "@/styles/theme";
import {
  attachWorkspacePairDragSource,
  canDragWorkspaceBeside,
} from "@/screens/workspace/workspace-pair-drag-source";

const ThemedGripVertical = withUnistyles(GripVertical);
const gripColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/**
 * Amble: on wide web layouts a sidebar workspace row has two drags.
 *
 * The row body is a native HTML5 drag source that the workspace deck accepts on either edge to
 * open the workspace beside (see `workspace-pair-drop-zone.ts`). Paseo's dnd-kit reorder cannot
 * start from the same element: its sensor adds a window `dragstart` preventDefault, which cancels
 * the browser's drag. So on these layouts reordering moves to a grip shown over the row's leading
 * edge on hover. Compact layouts and pointers that cannot hover, such as a tablet browser, keep
 * Paseo's whole-row long-press reorder; they open a workspace beside from the row menu.
 */
export function useSplitWorkspaceRowDrags(): boolean {
  const revealsWithoutHover = useRevealsWithoutHover();
  return isWeb && !revealsWithoutHover;
}

/** Whether this row's body is the open-beside drag source: wide web, another workspace open. */
export function useWorkspaceRowBesideDraggable(input: {
  enabled: boolean;
  serverId: string;
  workspaceId: string;
}): boolean {
  const isCompact = useIsCompactFormFactor();
  const active = useActiveWorkspaceSelection();
  return (
    input.enabled &&
    canDragWorkspaceBeside({
      isWeb,
      isCompact,
      active,
      selection: { serverId: input.serverId, workspaceId: input.workspaceId },
    })
  );
}

/** Returns the ref for the row container and makes it the open-beside drag source when eligible. */
export function useWorkspaceRowPairDrag(input: {
  enabled: boolean;
  serverId: string;
  workspaceId: string;
}): Ref<View> {
  const containerRef = useRef<View>(null);
  const { serverId, workspaceId } = input;
  const eligible = useWorkspaceRowBesideDraggable(input);

  useEffect(() => {
    if (!eligible) return;
    const element = containerRef.current as unknown as HTMLElement | null;
    if (!element) return;
    element.setAttribute("draggable", "true");
    const dispose = attachWorkspacePairDragSource(element, { serverId, workspaceId });
    return () => {
      dispose();
      element.removeAttribute("draggable");
    };
  }, [eligible, serverId, workspaceId]);

  return containerRef;
}

export const WorkspaceRowReorderHandle = memo(function WorkspaceRowReorderHandle({
  enabled,
  dragHandleProps,
  workspaceName,
  visible,
}: {
  enabled: boolean;
  dragHandleProps?: DraggableListDragHandleProps;
  workspaceName: string;
  visible: boolean;
}) {
  const setActivatorNodeRef = dragHandleProps?.setActivatorNodeRef;
  const setNode = useCallback(
    (node: View | null) => {
      // The handle sits inside the row's native drag source, so it opts out of starting one.
      const element = node as unknown as HTMLElement | null;
      if (element) element.setAttribute("draggable", "false");
      setActivatorNodeRef?.(node);
    },
    [setActivatorNodeRef],
  );

  if (!enabled || !dragHandleProps?.listeners) return null;
  return (
    <View
      ref={setNode}
      // Stays mounted through a drag, because dnd-kit keeps the activator node it was given, and
      // only takes pointer events while the row is hovered.
      style={[styles.slot, !visible && styles.hidden]}
      pointerEvents={visible ? "auto" : "none"}
      // This element is the sensor activator, so it keeps dnd-kit's role, tab stop and reorder
      // description and needs only an accessible name.
      {...dragHandleProps.attributes}
      {...dragHandleProps.listeners}
      accessibilityLabel={`Reorder ${workspaceName}`}
      testID="sidebar-workspace-reorder-handle"
    >
      <ThemedGripVertical size={14} uniProps={gripColorMapping} pointerEvents="none" />
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  slot: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: theme.spacing[2] + theme.iconSize.md,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  hidden: { opacity: 0 },
}));
