import { useSyncExternalStore } from "react";
import type { SettingsSearchResult } from "./settings-search";

/**
 * A settings-search reveal request. It is held in a module-level single slot so
 * it survives compact root→detail navigation (the sidebar unmounts) and is
 * consumed by the focused destination owner, which resolves the explicit anchor
 * or the matched label. Every request carries a monotonic id so an owner can
 * acknowledge exactly the request it applied; a stale owner's timeout/cleanup
 * cannot clear a newer request.
 */
export interface SettingsRevealIntent {
  /** Monotonic request identity, assigned by requestSettingsReveal. */
  id: number;
  kind: "app" | "host-section";
  /** App section slug, or the host section slug for a host-section intent. */
  section: string;
  serverId?: string;
  /** Explicit control/group anchor testID within the section, when known. */
  anchor?: string;
  /** The matched row label; the owner focuses the control with this exact label. */
  labelText?: string;
}

export type SettingsRevealRequest = Omit<SettingsRevealIntent, "id">;

/** Tab-label matches carry anchors too; they must request focus after routing. */
export function settingsSearchRevealRequest(
  result: SettingsSearchResult,
): SettingsRevealRequest | null {
  if (result.kind === "host" || (!result.matchText && !result.anchor)) return null;
  return {
    kind: result.kind,
    section: result.id,
    serverId: result.serverId,
    anchor: result.anchor,
    labelText: result.matchText ?? result.label,
  };
}

let pending: SettingsRevealIntent | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Sidebar controls moved from Appearance to their own section; old anchors keep resolving. */
function normalizeLegacyReveal(request: SettingsRevealRequest): SettingsRevealRequest {
  if (
    request.kind === "app" &&
    request.section === "appearance" &&
    request.anchor === "settings-appearance-sidebar"
  ) {
    return { ...request, section: "sidebar", anchor: "settings-sidebar-nav" };
  }
  // The saved MCP tools moved from Tools & prompts to the MCP tab. A request that still names
  // the old page for one of their controls lands on the tab that owns them now.
  if (
    request.kind === "host-section" &&
    (request.section === "tools" || request.section === "amble-tools") &&
    request.anchor?.startsWith("mcp-tools")
  ) {
    return { ...request, section: "mcp" };
  }
  // Access from other computers is on Devices; it was on Tools & prompts, then Permissions.
  if (request.kind === "host-section" && isMovedAccessRow(request)) {
    return { ...request, section: "devices" };
  }
  // Permission rows moved from Daemon to their own tab.
  if (request.kind === "host-section" && isMovedPermissionRow(request)) {
    return { ...request, section: "permissions" };
  }
  return request;
}

function isMovedAccessRow({ section, anchor }: SettingsRevealRequest): boolean {
  return (
    (section === "tools" || section === "amble-tools" || section === "permissions") &&
    (anchor?.startsWith("host-remote-access-") ?? false)
  );
}

function isMovedPermissionRow({ section, anchor }: SettingsRevealRequest): boolean {
  return (
    (section === "daemon" || section === "host") &&
    (anchor === "host-wake-setup-toggle" || anchor === "host-options-settings")
  );
}

export function requestSettingsReveal(request: SettingsRevealRequest): SettingsRevealIntent {
  const intent: SettingsRevealIntent = { ...normalizeLegacyReveal(request), id: nextId++ };
  pending = intent;
  emit();
  return intent;
}

/**
 * Clear the pending request. With an `id`, only clears when it still matches, so
 * an owner acknowledges its own request and cannot clear a newer one. Without an
 * `id`, clears unconditionally — used only for explicit user navigation.
 */
export function clearSettingsReveal(id?: number): void {
  if (!pending) return;
  if (id !== undefined && pending.id !== id) return;
  pending = null;
  emit();
}

export function getSettingsReveal(): SettingsRevealIntent | null {
  return pending;
}

export function subscribeSettingsReveal(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSettingsRevealIntent(): SettingsRevealIntent | null {
  return useSyncExternalStore(subscribeSettingsReveal, getSettingsReveal, getSettingsReveal);
}
