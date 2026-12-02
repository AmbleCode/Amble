import { createElement, useEffect, useState, type ReactNode } from "react";
import { WORKSPACE_FILE_DRAG_MIME } from "@/attachments/workspace-file-drag";
import { resolveSplitDropPosition, type SplitDropZoneHover } from "@/components/split-drop-zone";
import { createWorkspaceFileTabTarget } from "@/workspace/file-open";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { useWorkspaceLayoutStore, findPaneById } from "@/stores/workspace-layout-store";
import { resolveWorkspaceFileSplitDrop } from "./file-split-drop";
import { WindowTabDragSurface, resolveWindowTabDragSurface } from "./window-drag-surface";

export function useWorkspaceFileSplitDragging(input: {
  serverId: string;
  workspaceId: string;
  active: boolean;
  allowSplit: boolean;
}): ReactNode {
  const { serverId, workspaceId, active, allowSplit } = input;
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<SplitDropZoneHover | null>(null);
  const splitLayout = useWorkspaceLayoutStore((state) => state.layoutMode === "split-panes");
  const route = buildHostWorkspaceRoute(serverId, workspaceId);
  useEffect(() => {
    if (!active || !allowSplit || !splitLayout || typeof document === "undefined") return;
    const key = `${serverId}:${workspaceId}`;
    const supported = () => useWorkspaceLayoutStore.getState().layoutMode === "split-panes";
    const isFile = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes(WORKSPACE_FILE_DRAG_MIME);
    const reset = () => {
      setDragging(false);
      setPreview(null);
    };
    const enter = (event: DragEvent) => {
      if (isFile(event) && supported()) setDragging(true);
    };
    const start = (event: DragEvent) => {
      if (
        isFile(event) &&
        supported() &&
        resolveWorkspaceFileSplitDrop(
          event.dataTransfer!.getData(WORKSPACE_FILE_DRAG_MIME),
          serverId,
          workspaceId,
        )
      )
        setDragging(true);
    };
    const target = (event: DragEvent) => {
      const element =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-workspace-tab-drag-surface]")
          : null;
      const pane = resolveWindowTabDragSurface(element);
      const store = useWorkspaceLayoutStore.getState();
      if (
        !element ||
        !pane ||
        pane.dataset.windowTabPane !== route ||
        !pane.dataset.workspacePaneId ||
        pane.dataset.workspacePaneId === store.explorerSidebarPaneIdByWorkspace[key]
      )
        return null;
      const layout = store.layoutByWorkspace[key];
      if (!layout || !findPaneById(layout.root, pane.dataset.workspacePaneId)) return null;
      const rect = element.getBoundingClientRect();
      const position = resolveSplitDropPosition({
        width: rect.width,
        height: rect.height,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      return position === "center" ? null : { paneId: pane.dataset.workspacePaneId, position };
    };
    const over = (event: DragEvent) => {
      if (!isFile(event) || !supported()) return;
      const next = target(event);
      if (!next) {
        setPreview(null);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      setPreview((current) =>
        current?.paneId === next.paneId && current.position === next.position ? current : next,
      );
    };
    const drop = (event: DragEvent) => {
      if (!isFile(event)) return;
      const destination = target(event);
      const location = resolveWorkspaceFileSplitDrop(
        event.dataTransfer!.getData(WORKSPACE_FILE_DRAG_MIME),
        serverId,
        workspaceId,
      );
      reset();
      if (!destination || !location || !supported()) return;
      event.preventDefault();
      event.stopPropagation();
      const store = useWorkspaceLayoutStore.getState();
      const tabId = store.openTab({
        workspaceKey: key,
        target: createWorkspaceFileTabTarget(location),
        intent: "reveal",
        placement: { mode: "prefer", paneId: destination.paneId },
      });
      if (tabId)
        store.splitPane(key, {
          tabId,
          targetPaneId: destination.paneId,
          position: destination.position,
        });
    };
    const leave = (event: DragEvent) => {
      setPreview(null);
      // Crossing into an iframe can report no relatedTarget too. Only dismiss
      // all targets when the pointer leaves the viewport; dragend owns local cancellation.
      if (
        !event.relatedTarget &&
        (event.clientX <= 0 ||
          event.clientY <= 0 ||
          event.clientX >= window.innerWidth ||
          event.clientY >= window.innerHeight)
      )
        reset();
    };
    const idle = (event: PointerEvent) => {
      if (event.buttons === 0) reset();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") reset();
    };
    const hidden = () => {
      if (document.hidden) reset();
    };
    document.addEventListener("dragstart", start);
    document.addEventListener("dragenter", enter, true);
    document.addEventListener("dragover", over, true);
    document.addEventListener("drop", drop, true);
    document.addEventListener("dragleave", leave, true);
    document.addEventListener("dragend", reset, true);
    document.addEventListener("pointermove", idle, true);
    document.addEventListener("keydown", escape, true);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("blur", reset);
    return () => {
      reset();
      document.removeEventListener("dragstart", start);
      document.removeEventListener("dragenter", enter, true);
      document.removeEventListener("dragover", over, true);
      document.removeEventListener("drop", drop, true);
      document.removeEventListener("dragleave", leave, true);
      document.removeEventListener("dragend", reset, true);
      document.removeEventListener("pointermove", idle, true);
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("blur", reset);
    };
  }, [active, allowSplit, splitLayout, serverId, workspaceId, route]);
  return createElement(WindowTabDragSurface, {
    active: active && allowSplit && splitLayout && dragging,
    route,
    preview,
    edgesOnly: true,
  });
}
