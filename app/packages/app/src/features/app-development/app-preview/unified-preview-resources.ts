import type { WorkspaceTab } from "@/workspace-tabs/model";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { readUnifiedPreviewState } from "./unified-preview-state";

/**
 * The resources one preview tab owns. A unified preview can hold two children: a
 * script guest and a native preview screen. The tab's own target still names one
 * of them. Browser cleanup reads the guest identities, while native ownership
 * keeps its child mounted until tab closure. The native child releases its own
 * reservation on unmount through the existing scoped control owner.
 */
export interface PreviewTabResources {
  browserGuestIds: string[];
  nativePreviewIds: string[];
  /**
   * This tab keeps a native child mounted. A host without independent native
   * previews has no identity to store, so ownership is tracked separately: such a
   * tab must stay retained too, or the mount cap would drop a running app.
   */
  ownsNative: boolean;
}

function stateObject(state: JsonValue | undefined): Record<string, JsonValue> | null {
  return state && typeof state === "object" && !Array.isArray(state)
    ? (state as Record<string, JsonValue>)
    : null;
}

export function collectPreviewTabResources(
  tab: Pick<WorkspaceTab, "target" | "state">,
): PreviewTabResources {
  const browserGuestIds: string[] = [];
  const nativePreviewIds: string[] = [];
  if (tab.target.kind === "browser") browserGuestIds.push(tab.target.browserId);
  if (tab.target.kind === "native_preview") nativePreviewIds.push(tab.target.previewId);
  const stored = readUnifiedPreviewState(tab.state);
  if (stored.scriptBrowserId && !browserGuestIds.includes(stored.scriptBrowserId))
    browserGuestIds.push(stored.scriptBrowserId);
  if (stored.nativePreviewId && !nativePreviewIds.includes(stored.nativePreviewId))
    nativePreviewIds.push(stored.nativePreviewId);
  return {
    browserGuestIds,
    nativePreviewIds,
    ownsNative: stored.nativeSelected || nativePreviewIds.length > 0,
  };
}

/** The stored native identity only, for the paths that must not open a screen. */
export function readStoredNativePreviewId(state: JsonValue | undefined): string | undefined {
  return readUnifiedPreviewState(state).nativePreviewId;
}

export function readStoredScriptBrowserId(state: JsonValue | undefined): string | undefined {
  const stored = stateObject(state);
  const value = stored?.scriptBrowserId;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
