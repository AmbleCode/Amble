import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import { getOverlayRoot } from "@/lib/overlay-root";
import { createPortal } from "react-dom";
import { getIsElectron } from "@/constants/platform";
import { useRetainedPanelActive } from "@/components/retained-panel";
export function StudioFrame({
  children,
  visible,
  corner,
  enabled,
  sidePaneId,
  expanded,
  onExitExpanded,
  onShowAgent,
  onShowControls,
  exitLabel = "Restore",
  showFloatingActions = true,
}: {
  children: ReactNode;
  visible: boolean;
  corner: boolean;
  enabled: boolean;
  sidePaneId: string | null;
  expanded: boolean;
  onExitExpanded: () => void;
  onShowAgent: () => void;
  onShowControls: () => void;
  /** Names the full-screen exit when it returns to another view. */
  exitLabel?: string;
  showFloatingActions?: boolean;
}) {
  const panelActive = useRetainedPanelActive();
  const presented = visible && panelActive;
  const anchor = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!expanded || !presented) return;
    const exit = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onExitExpanded();
      }
    };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [expanded, presented, onExitExpanded]);
  const [bounds, setBounds] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const portal = enabled && getIsElectron();
  useLayoutEffect(() => {
    if (!portal || !anchor.current) return;
    const node = anchor.current;
    // Pane IDs are local to a workspace. Retained and beside workspaces can
    // contain the same ID, including hidden panes with zero bounds.
    const workspace = node.closest<HTMLElement>("[data-workspace-layout]");
    const source = node.closest<HTMLElement>("[data-workspace-pane-id]");
    const side = sidePaneId
      ? Array.from(workspace?.querySelectorAll<HTMLElement>("[data-workspace-pane-id]") ?? []).find(
          (pane) => pane.dataset.workspacePaneId === sidePaneId,
        )
      : null;
    const update = () => {
      const rect = node.getBoundingClientRect(),
        workspaceRect = workspace?.getBoundingClientRect(),
        sideRect = side?.getBoundingClientRect(),
        sourceRect = source?.getBoundingClientRect();
      const targetRect = sideRect?.width && sideRect.height ? sideRect : sourceRect;
      const height = Math.max(
        0,
        Math.min(
          Math.min(window.innerHeight * 0.48, 480) - 12,
          (workspaceRect?.height ?? window.innerHeight) - 24,
        ),
      );
      let next = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      if (corner) {
        next =
          workspaceRect && (!workspaceRect.width || !workspaceRect.height)
            ? { left: 0, top: 0, width: 0, height: 0 }
            : {
                left: (targetRect?.left ?? window.innerWidth - 280) + 12,
                top: (workspaceRect?.bottom ?? window.innerHeight) - height - 24,
                width: Math.max(0, (targetRect?.width ?? 280) - 24),
                height,
              };
      }
      setBounds((old) =>
        Object.keys(next).every(
          (key) => old[key as keyof typeof old] === next[key as keyof typeof next],
        )
          ? old
          : next,
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    if (workspace) observer.observe(workspace);
    if (source) observer.observe(source);
    if (side) observer.observe(side);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [portal, corner, sidePaneId, presented]);
  const anchorStyle = useMemo<CSSProperties>(
    () => ({
      display: presented && !corner ? "flex" : "none",
      flex: 1,
      minHeight: 0,
    }),
    [presented, corner],
  );
  const frameStyle = useMemo<CSSProperties>(
    () => ({
      // A retained pane can measure zero while hidden. Its portal lives outside
      // that pane, so overflowing controls would otherwise paint at (0, 0).
      display: presented && (expanded || (bounds.width > 0 && bounds.height > 0)) ? "flex" : "none",
      flexDirection: "column",
      position: "fixed",
      overflow: "hidden",
      ...(expanded ? { left: 0, top: 0, width: "100vw", height: "100vh" } : bounds),
      // Resident guests own the browser plane; overlays must remain above both.
      zIndex: 0,
    }),
    [presented, bounds, expanded],
  );
  return (
    <div ref={anchor} style={anchorStyle}>
      {portal
        ? createPortal(
            <div style={frameStyle} data-testid={expanded ? "expanded-preview" : undefined}>
              {children}
            </div>,
            document.getElementById("root")!,
          )
        : children}
      {expanded && presented && portal && showFloatingActions
        ? createPortal(
            <View style={desktopStyles.actions}>
              <Button size="sm" variant="ghost" onPress={onShowAgent}>
                Agent
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onPress={onShowControls}
                testID="expanded-desktop-controls"
              >
                Controls
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onPress={onExitExpanded}
                testID="expanded-desktop-restore"
              >
                {exitLabel}
              </Button>
            </View>,
            getOverlayRoot(),
          )
        : null}
    </div>
  );
}

const desktopStyles = StyleSheet.create((theme) => ({
  actions: {
    position: "absolute",
    top: theme.spacing[2],
    right: theme.spacing[2],
    zIndex: 5,
    pointerEvents: "auto",
    flexDirection: "row",
    gap: theme.spacing[1],
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
}));
