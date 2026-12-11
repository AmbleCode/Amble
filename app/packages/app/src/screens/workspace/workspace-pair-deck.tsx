import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useSessionStore } from "@/stores/session-store";
import { selectWorkspaceExists } from "@/stores/session-store-hooks/selectors";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import {
  type ActiveWorkspaceSelection,
  useActiveWorkspaceSelection,
} from "@/stores/navigation-active-workspace-store";
import { useHasHydratedWorkspaces, useWorkspaceExists } from "@/stores/session-store-hooks";
import {
  areWorkspaceSelectionsEqual,
  canShowSecondaryWorkspace,
  getWorkspaceSelectionKey,
} from "./workspace-deck-retention";
import { WorkspacePairDeckEntry } from "./workspace-pair-deck-entry";
import { canDragWorkspaceBeside } from "./workspace-pair-drag-source";
import {
  attachWorkspacePairDropZone,
  type WorkspacePairDropSide,
} from "./workspace-pair-drop-zone";
import {
  WORKSPACE_PAIR_MIN_WIDTH,
  WorkspacePairDivider,
  useWorkspacePairResize,
} from "./workspace-pair-resize";
import { useWorkspacePairStore, type WorkspacePairSide } from "./workspace-pair-store";

/**
 * Which pane a workspace sits in: 0 on the left, 1 on the right, 2 for neither. Kept outside the
 * hook so the deck's own branching stays within the lint limit.
 */
function pairRank(
  selection: ActiveWorkspaceSelection,
  paired: ActiveWorkspaceSelection | null,
  activeSelection: ActiveWorkspaceSelection | null,
  secondarySide: WorkspacePairSide,
): number {
  if (!paired) return 0;
  if (areWorkspaceSelectionsEqual(selection, activeSelection)) {
    return secondarySide === "left" ? 1 : 0;
  }
  if (areWorkspaceSelectionsEqual(selection, paired)) return secondarySide === "left" ? 0 : 1;
  return 2;
}

/**
 * The second pane shows only where it can: never on native or compact layouts, never on a deck too
 * narrow for two panes, never for a workspace that is gone, and never for the one already open as
 * the primary.
 */
function visiblePair(
  secondary: ActiveWorkspaceSelection | null,
  activeSelection: ActiveWorkspaceSelection | null,
  layout: { native: boolean; compact: boolean; deckWidth: number; available: boolean },
): ActiveWorkspaceSelection | null {
  if (layout.native || layout.compact) return null;
  if (layout.deckWidth < WORKSPACE_PAIR_MIN_WIDTH * 2) return null;
  if (!layout.available || !activeSelection) return null;
  return areWorkspaceSelectionsEqual(activeSelection, secondary) ? null : secondary;
}

/**
 * Open beside: the route's workspace is the primary pane and the pair store's workspace sits
 * next to it on wide web layouts. The route deck keeps Paseo's retention; this hook supplies
 * the second selection to retain, the pane order, each pane and the divider.
 */
export function useWorkspacePairDeck(activeSelection: ActiveWorkspaceSelection | null) {
  const isCompact = useIsCompactFormFactor();
  const [deckWidth, setDeckWidth] = useState(0);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setDeckWidth(event.nativeEvent.layout.width),
    [],
  );
  const secondary = useWorkspacePairStore((state) => state.secondary);
  const secondarySide = useWorkspacePairStore((state) => state.secondarySide);
  const focusedSide = useWorkspacePairStore((state) => state.focusedSide);
  const focus = useWorkspacePairStore((state) => state.focus);
  const closeBeside = useWorkspacePairStore((state) => state.closeBeside);
  const secondaryHydrated = useHasHydratedWorkspaces(secondary?.serverId ?? null);
  const secondaryExists = useWorkspaceExists(
    secondary?.serverId ?? null,
    secondary?.workspaceId ?? null,
  );
  const secondaryAvailable = canShowSecondaryWorkspace({
    hasHydratedWorkspaces: secondaryHydrated,
    workspaceExists: secondaryExists,
  });

  // A workspace that was archived or removed closes its pane instead of showing an error.
  useEffect(() => {
    if (secondary && !secondaryAvailable) closeBeside();
  }, [closeBeside, secondary, secondaryAvailable]);

  // Navigating the primary pane to another workspace moves focus back to it.
  const priorPrimaryKey = useRef(
    activeSelection ? getWorkspaceSelectionKey(activeSelection) : null,
  );
  useEffect(() => {
    const key = activeSelection ? getWorkspaceSelectionKey(activeSelection) : null;
    if (priorPrimaryKey.current !== key) {
      priorPrimaryKey.current = key;
      focus("primary");
    }
  }, [activeSelection, focus]);

  const visibleSecondary = visiblePair(secondary, activeSelection, {
    native: isNative,
    compact: isCompact,
    deckWidth,
    available: secondaryAvailable,
  });
  // A narrow deck hides the second pane without expiring its mounted drafts.
  const retainedSecondary = isNative || !secondaryAvailable ? null : secondary;
  const pairResize = useWorkspacePairResize(deckWidth, Boolean(visibleSecondary));

  const { deckRef, dragSide } = useWorkspacePairDropTarget(
    activeSelection,
    !isNative && !isCompact && deckWidth >= WORKSPACE_PAIR_MIN_WIDTH * 2,
  );
  const paired = Boolean(visibleSecondary);

  const rank = (selection: ActiveWorkspaceSelection) =>
    pairRank(selection, visibleSecondary, activeSelection, secondarySide);

  function orderEntries<T extends { selection: ActiveWorkspaceSelection }>(entries: T[]): T[] {
    return paired ? [...entries].sort((a, b) => rank(a.selection) - rank(b.selection)) : entries;
  }

  function renderEntry(input: {
    selection: ActiveWorkspaceSelection;
    active: boolean;
    onUnmountInactive: (selection: ActiveWorkspaceSelection) => void;
  }): ReactNode {
    const beside = areWorkspaceSelectionsEqual(input.selection, visibleSecondary);
    const visible = input.active || beside;
    const side: WorkspacePairSide = beside ? "secondary" : "primary";
    const onLeft = beside ? secondarySide === "left" : secondarySide === "right";
    return (
      <WorkspacePairDeckEntry
        key={getWorkspaceSelectionKey(input.selection)}
        selection={input.selection}
        visible={visible}
        focused={visible && (paired ? focusedSide === side : input.active)}
        side={side}
        paired={paired}
        fraction={onLeft ? pairResize.leftFraction : 1 - pairResize.leftFraction}
        position={onLeft ? "left" : "right"}
        onFocus={focus}
        onCloseBeside={closeBeside}
        recoveryRequested={false}
        onUnmountInactive={input.onUnmountInactive}
      />
    );
  }

  const overlay = (
    <>
      {paired ? <WorkspacePairDivider width={deckWidth} {...pairResize} /> : null}
      {dragSide ? (
        <View
          pointerEvents="none"
          style={[styles.dropZone, dragSide === "left" ? styles.dropLeft : styles.dropRight]}
          testID={`workspace-pair-drop-${dragSide}`}
        >
          <Text style={styles.dropText}>Open workspace beside</Text>
        </View>
      ) : null}
    </>
  );

  return { deckRef, onLayout, paired, retainedSecondary, orderEntries, renderEntry, overlay };
}

/** Dropping a sidebar row on either edge of the deck opens that workspace beside. */
function useWorkspacePairDropTarget(
  activeSelection: ActiveWorkspaceSelection | null,
  fits: boolean,
) {
  const deckRef = useRef<View>(null);
  const [dragSide, setDragSide] = useState<WorkspacePairDropSide | null>(null);
  useEffect(() => {
    if (!fits || !activeSelection) return;
    const element = deckRef.current as unknown as HTMLElement | null;
    if (!element) return;
    return attachWorkspacePairDropZone(element, {
      primary: activeSelection,
      exists: (selection) =>
        selectWorkspaceExists(
          useSessionStore.getState(),
          selection.serverId,
          selection.workspaceId,
        ),
      hover: setDragSide,
      drop: (selection, side) => useWorkspacePairStore.getState().openBeside(selection, side),
    });
  }, [activeSelection, fits]);
  return { deckRef, dragSide };
}

/**
 * Sidebar actions for Open beside. Null where a second pane cannot show: native, compact
 * layouts, no open workspace, or the row is the workspace already open.
 */
export function useOpenBesideActions(input: {
  serverId?: string;
  workspaceId?: string;
}): { openRight(): void; openLeft(): void } | null {
  const isCompact = useIsCompactFormFactor();
  const current = useActiveWorkspaceSelection();
  const { serverId, workspaceId } = input;
  const openRight = useCallback(() => {
    if (serverId && workspaceId)
      useWorkspacePairStore.getState().openBeside({ serverId, workspaceId }, "right");
  }, [serverId, workspaceId]);
  const openLeft = useCallback(() => {
    if (serverId && workspaceId)
      useWorkspacePairStore.getState().openBeside({ serverId, workspaceId }, "left");
  }, [serverId, workspaceId]);
  const available =
    Boolean(serverId && workspaceId) &&
    canDragWorkspaceBeside({
      isWeb,
      isCompact,
      active: current,
      selection: { serverId: serverId ?? "", workspaceId: workspaceId ?? "" },
    });
  return available ? { openRight, openLeft } : null;
}

const styles = StyleSheet.create((theme) => ({
  dropZone: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: "28%",
    zIndex: 20,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: theme.colors.surface2,
    borderWidth: 2,
    borderColor: theme.colors.border,
  },
  dropLeft: { left: 0 },
  dropRight: { right: 0 },
  dropText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
