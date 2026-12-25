import { createElement, useEffect, useState, type ReactNode, type RefObject } from "react";
import type { View } from "react-native";
import { getDesktopHost } from "@/desktop/host";
import { useStableEvent } from "@/hooks/use-stable-event";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { useWorkspaceLayoutStore, findPaneById } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "./model";
import { resolveSplitDropPosition, type SplitDropZoneHover } from "@/components/split-drop-zone";
import { StyleSheet } from "react-native-unistyles";
import { panelTargetSupportsHost } from "@/plugins/workspace-panels/locations";
import { collectAllTabs } from "@/stores/workspace-layout-store";
import { WindowTabDragSurface, resolveWindowTabDragSurface } from "./window-drag-surface";

export const WINDOW_TAB_DRAG_TYPE = "application/x-amble-workspace-tab";
const dragStyles = StyleSheet.create((theme) => ({
  target: { borderColor: theme.colors.accent },
}));
export function supportsWindowTabDragging(): boolean {
  return Boolean(getDesktopHost()?.window?.prepareTabDrag && getDesktopHost()?.window?.dropTab);
}

/** Mouse drags use the OS drag session; touch and keyboard retain the existing sensors. */
export function useWindowTabDragSource(ref: RefObject<View | null>, enabled: boolean): void {
  useEffect(() => {
    const element = ref.current as unknown as HTMLElement | null;
    if (!enabled || !supportsWindowTabDragging() || !element?.setAttribute) return;
    element.draggable = true;
    return () => {
      element.draggable = false;
    };
  }, [enabled, ref]);
}

export function parseWindowTabDrag(raw: string): { token: string; route: string } | null {
  if (raw.length > 4096) return null;
  try {
    const value = JSON.parse(raw);
    return value &&
      typeof value.route === "string" &&
      /^\/h\/[A-Za-z0-9%._~-]+\/workspace\/[A-Za-z0-9%._~-]+$/.test(value.route) &&
      typeof value.token === "string" &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value.token)
      ? { token: value.token, route: value.route }
      : null;
  } catch {
    return null;
  }
}

export function useWorkspaceWindowTabDragging(input: {
  serverId: string;
  workspaceId: string;
  active: boolean;
  allowSplit?: boolean;
  onMove(tabId: string, destinationToken: string): Promise<void>;
  onFailure(): void;
}): { dropPreview: SplitDropZoneHover | null; dropSurface: ReactNode } {
  const { serverId, workspaceId, active, allowSplit } = input;
  const move = useStableEvent(input.onMove);
  const fail = useStableEvent(input.onFailure);
  const [dropPreview, setDropPreview] = useState<SplitDropZoneHover | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const bridge = getDesktopHost()?.window;
    if (!active || !supportsWindowTabDragging() || typeof document === "undefined") return;
    const route = buildHostWorkspaceRoute(serverId, workspaceId);
    const key = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
    if (!key) return;
    const drags = new Map<string, { tabId: string; ready: Promise<void> }>();
    let currentToken: string | null = null;
    let disposed = false;
    let preview: { element: HTMLElement; outline: string; offset: string } | null = null;
    const rowFor = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>("[data-workspace-tab-row]") : null;
    const ownRow = (row: HTMLElement | null) => row?.dataset.workspaceTabRow === route;
    const clearPreview = () => {
      setDropPreview(null);
      if (!preview) return;
      preview.element.style.outline = preview.outline;
      preview.element.style.outlineOffset = preview.offset;
      preview = null;
    };
    const start = (event: DragEvent) => {
      const row = rowFor(event.target);
      const tab =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-workspace-tab-id]")
          : null;
      if (!ownRow(row) || !tab || !event.dataTransfer || tab.draggable !== true) return;
      // Retained workspace presentations can share document listeners. One
      // native gesture must create one token and one destination request.
      event.stopImmediatePropagation();
      const token = crypto.randomUUID();
      currentToken = token;
      setDragging(true);
      const ready = bridge!.prepareTabDrag!({ route, token });
      void ready.catch(() => {
        drags.delete(token);
        fail();
      });
      drags.set(token, { tabId: tab.dataset.workspaceTabId!, ready });
      event.dataTransfer.setData(WINDOW_TAB_DRAG_TYPE, JSON.stringify({ route, token }));
      event.dataTransfer.effectAllowed = "move";
    };
    const destination = (target: EventTarget | null) => {
      target = resolveWindowTabDragSurface(target) ?? target;
      if (!(target instanceof Element)) return null;
      const row = rowFor(target);
      const pane = target.closest<HTMLElement>("[data-window-tab-pane]");
      if (ownRow(row) && row?.dataset.workspacePaneId)
        return { element: row, paneId: row.dataset.workspacePaneId, row };
      if (pane?.dataset.windowTabPane === route && pane.dataset.workspacePaneId)
        return { element: pane, paneId: pane.dataset.workspacePaneId, row: null };
      return null;
    };
    const over = (event: DragEvent) => {
      if (!Array.from(event.dataTransfer?.types ?? []).includes(WINDOW_TAB_DRAG_TYPE)) {
        clearPreview();
        return;
      }
      const target = destination(event.target);
      if (!target) {
        clearPreview();
        return;
      }
      event.preventDefault();
      // Chat/file/terminal drop targets own other payloads. Claim tab drags before
      // those targets cancel them or replace the move cursor with a file cursor.
      event.stopImmediatePropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      if (currentToken && drags.has(currentToken) && !target.row) {
        if (preview) clearPreview();
        const rect = target.element.getBoundingClientRect();
        const explorerId = useWorkspaceLayoutStore.getState().explorerSidebarPaneIdByWorkspace[key];
        const position =
          allowSplit === false || target.paneId === explorerId
            ? "center"
            : resolveSplitDropPosition({
                width: rect.width,
                height: rect.height,
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
              });
        setDropPreview((current) =>
          current?.paneId === target.paneId && current.position === position
            ? current
            : { paneId: target.paneId, position },
        );
        return;
      }
      clearPreview();
      preview = {
        element: target.element,
        outline: target.element.style.outline,
        offset: target.element.style.outlineOffset,
      };
      target.element.style.outline = `2px solid ${dragStyles.target.borderColor}`;
      target.element.style.outlineOffset = "-2px";
    };
    const drop = (event: DragEvent) => {
      const drag = parseWindowTabDrag(event.dataTransfer?.getData(WINDOW_TAB_DRAG_TYPE) ?? "");
      const target = destination(event.target);
      clearPreview();
      setDragging(false);
      if (!drag || drag.route !== route || !target) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const store = useWorkspaceLayoutStore.getState();
      const layout = store.layoutByWorkspace[key];
      const pane = layout && findPaneById(layout.root, target.paneId);
      if (!pane) return;
      const chips = target.row
        ? Array.from(target.row.querySelectorAll<HTMLElement>("[data-workspace-tab-id]"))
        : [];
      const before = chips.find((chip) => {
        const rect = chip.getBoundingClientRect();
        return event.clientX < rect.left + rect.width / 2;
      });
      const index = before
        ? Math.max(0, pane.tabIds.indexOf(before.dataset.workspaceTabId!))
        : pane.tabIds.length;
      const local = drags.get(drag.token);
      if (local) {
        const tab = collectAllTabs(layout.root).find((entry) => entry.tabId === local.tabId);
        const explorerId = store.explorerSidebarPaneIdByWorkspace[key];
        if (
          !tab ||
          !panelTargetSupportsHost(
            serverId,
            tab.target,
            pane.id === explorerId ? "explorer" : "main",
          )
        )
          return;
        const rect = target.element.getBoundingClientRect();
        const position =
          target.row || allowSplit === false || pane.id === explorerId
            ? "center"
            : resolveSplitDropPosition({
                width: rect.width,
                height: rect.height,
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
              });
        if (position !== "center")
          store.splitPane(key, { tabId: local.tabId, targetPaneId: pane.id, position });
        else {
          store.moveTabToPane(key, local.tabId, pane.id);
          const ids = pane.tabIds.filter((id) => id !== local.tabId);
          const at =
            index -
            (pane.tabIds.indexOf(local.tabId) >= 0 && pane.tabIds.indexOf(local.tabId) < index
              ? 1
              : 0);
          ids.splice(at, 0, local.tabId);
          store.reorderTabsInPane(key, pane.id, ids);
        }
      } else {
        void bridge!.dropTab!({ ...drag, paneId: pane.id, index }).catch(fail);
      }
    };
    const end = () => {
      clearPreview();
      setDragging(false);
      const token = currentToken;
      currentToken = null;
      if (token)
        void bridge!
          .endTabDrag?.(token)
          .then((claimed) => {
            if (!claimed) drags.delete(token);
            return undefined;
          })
          .catch(() => undefined);
    };
    const leave = (event: DragEvent) => {
      if (!destination(event.relatedTarget)) clearPreview();
      if (!event.relatedTarget) setDragging(false);
    };
    const enter = (event: DragEvent) => {
      if (Array.from(event.dataTransfer?.types ?? []).includes(WINDOW_TAB_DRAG_TYPE))
        setDragging(true);
    };
    const blur = () => {
      clearPreview();
      setDragging(false);
    };
    const idlePointer = (event: PointerEvent) => {
      if (event.buttons === 0) end();
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") end();
    };
    const visibility = () => {
      if (document.hidden) blur();
    };
    const subscription = getDesktopHost()?.events?.on?.("workspace-tabs-drop", (payload) => {
      const request = payload as { token?: string; route?: string } | null;
      const drag = request?.token ? drags.get(request.token) : undefined;
      if (!drag || request?.route !== route) return;
      drags.delete(request.token!);
      void drag.ready
        .then(() => {
          if (!disposed) return move(drag.tabId, request.token!);
          return undefined;
        })
        .catch(fail)
        .finally(() => bridge!.cancelDetachedTab?.(request.token!))
        .catch(() => undefined);
    });
    document.addEventListener("dragstart", start);
    document.addEventListener("dragenter", enter, true);
    document.addEventListener("dragover", over, true);
    document.addEventListener("drop", drop, true);
    document.addEventListener("dragleave", leave, true);
    document.addEventListener("dragend", end, true);
    document.addEventListener("pointermove", idlePointer, true);
    document.addEventListener("keydown", keyDown, true);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", blur);
    return () => {
      disposed = true;
      clearPreview();
      setDragging(false);
      document.removeEventListener("dragstart", start);
      document.removeEventListener("dragenter", enter, true);
      document.removeEventListener("dragover", over, true);
      document.removeEventListener("drop", drop, true);
      document.removeEventListener("dragleave", leave, true);
      document.removeEventListener("dragend", end, true);
      document.removeEventListener("pointermove", idlePointer, true);
      document.removeEventListener("keydown", keyDown, true);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", blur);
      void Promise.resolve(subscription).then((dispose) => dispose?.());
      for (const token of drags.keys()) void bridge!.endTabDrag?.(token).catch(() => undefined);
    };
  }, [serverId, workspaceId, active, allowSplit, move, fail]);
  return {
    dropPreview: active ? dropPreview : null,
    dropSurface: createElement(WindowTabDragSurface, {
      active: active && dragging,
      route: buildHostWorkspaceRoute(serverId, workspaceId),
      preview: dropPreview,
    }),
  };
}
