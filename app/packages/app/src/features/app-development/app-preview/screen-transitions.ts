/**
 * Screen-transition policy for the app preview.
 *
 * A previewed app changes screens in three ways: an in-surface navigation, a
 * redirect that lands the guest on another document, or a new window/popup
 * (`window.open`), which is how OAuth "Continue with ..." buttons start a login.
 * The viewer must follow the first two and capture the third into a rendered
 * surface instead of leaving an empty viewport.
 *
 * This module owns only the decision. It never reads a guest, a DOM, or a
 * network. Callers apply the result to their own viewport implementation (the
 * Electron `<webview>`, a browser iframe, or a remote stream), so there is one
 * policy across every surface.
 *
 * Grant model: `view` is the authority to render a captured screen. `control`
 * is the authority to attach to an interactive surface — a popup the viewer
 * may type into. Missing authority blocks with an explicit code; it never
 * silently drops the request, because a dropped request is the blank screen.
 */

export type PreviewScreenChangeKind = "navigation" | "redirect" | "popup";

export interface PreviewViewerGrant {
  /** Render captured screens. Missing means the viewer is not admitted. */
  view: boolean;
  /** Attach to an interactive window opened by the app. */
  control: boolean;
}

export const PREVIEW_FULL_GRANT: PreviewViewerGrant = { view: true, control: true };

export type PreviewScreenBlockCode =
  | "PREVIEW_URL_BLOCKED"
  | "PREVIEW_ACCESS_DENIED"
  | "PREVIEW_CONTROL_REQUIRED";

export type PreviewScreenChange =
  | { action: "follow"; sourceBrowserId: string; url: string; kind: "navigation" | "redirect" }
  | { action: "capture"; sourceBrowserId: string; url: string; name: string | null }
  | { action: "blocked"; sourceBrowserId: string; code: PreviewScreenBlockCode };

export interface PreviewScreenChangeInput {
  sourceBrowserId: string;
  kind: PreviewScreenChangeKind;
  url: string;
  grant: PreviewViewerGrant;
  /** Popup frame name, when the app named one (`window.open(url, "oauth")`). */
  name?: string;
}

const VIEWABLE_PROTOCOLS = new Set(["http:", "https:"]);

/**
 * True when a URL may be rendered inside a preview surface. `about:blank` is
 * allowed because a captured surface may start empty before the app writes to
 * it. Every other scheme fails closed.
 */
export function isViewablePreviewUrl(value: string | null | undefined): boolean {
  if (typeof value !== "string" || value.trim().length === 0) {
    return false;
  }
  if (value === "about:blank") {
    return true;
  }
  try {
    return VIEWABLE_PROTOCOLS.has(new URL(value).protocol);
  } catch {
    return false;
  }
}

/**
 * Decide what a screen change means for the viewer.
 *
 * - navigation / redirect follow in the current surface, which keeps a login
 *   round-trip (google -> app callback) inside the same viewport.
 * - popup becomes a captured surface, which the caller renders. A popup the
 *   viewer may not control is blocked with `PREVIEW_CONTROL_REQUIRED`.
 * - anything the viewer cannot render is blocked with a code, never ignored.
 */
export function classifyPreviewScreenChange(input: PreviewScreenChangeInput): PreviewScreenChange {
  const sourceBrowserId = input.sourceBrowserId;
  if (!input.grant.view) {
    return { action: "blocked", sourceBrowserId, code: "PREVIEW_ACCESS_DENIED" };
  }
  if (!isViewablePreviewUrl(input.url)) {
    return { action: "blocked", sourceBrowserId, code: "PREVIEW_URL_BLOCKED" };
  }
  if (input.kind === "popup") {
    if (!input.grant.control) {
      return { action: "blocked", sourceBrowserId, code: "PREVIEW_CONTROL_REQUIRED" };
    }
    const name = input.name?.trim();
    return { action: "capture", sourceBrowserId, url: input.url, name: name ? name : null };
  }
  return { action: "follow", sourceBrowserId, url: input.url, kind: input.kind };
}

export interface PreviewScreenState {
  /** The URL the viewer currently renders. */
  url: string;
  /** A captured window the viewer must render in addition to `url`. */
  captured: { url: string; name: string | null } | null;
  /** A visible block reason, or null. Never a blank surface. */
  blocked: PreviewScreenBlockCode | null;
}

export function initialPreviewScreenState(url: string): PreviewScreenState {
  return { url, captured: null, blocked: null };
}

/**
 * Fold a change into viewer state. Following updates the rendered URL;
 * capturing keeps the current screen and records the popup; blocking records
 * the reason so the caller can render an explicit state.
 */
export function applyPreviewScreenChange(
  current: PreviewScreenState,
  change: PreviewScreenChange,
): PreviewScreenState {
  switch (change.action) {
    case "follow":
      return { url: change.url, captured: null, blocked: null };
    case "capture":
      return {
        url: current.url,
        captured: { url: change.url, name: change.name },
        blocked: null,
      };
    case "blocked":
      return { url: current.url, captured: null, blocked: change.code };
  }
}

const BLOCK_CODES = new Set<PreviewScreenBlockCode>([
  "PREVIEW_URL_BLOCKED",
  "PREVIEW_ACCESS_DENIED",
  "PREVIEW_CONTROL_REQUIRED",
]);

export function isPreviewScreenBlockCode(value: unknown): value is PreviewScreenBlockCode {
  return typeof value === "string" && BLOCK_CODES.has(value as PreviewScreenBlockCode);
}
