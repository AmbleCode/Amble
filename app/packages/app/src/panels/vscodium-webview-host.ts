import { WEB_SURFACE_PLANE } from "@/lib/web-surface-plane";

const HOST_ID = "amble-vscodium-webview-host";

interface VscodiumWebviewEntry {
  surface: HTMLDivElement;
  webview: HTMLElement;
}

const entries = new Map<string, VscodiumWebviewEntry>();

function ownerDocument(): Document | null {
  return typeof document === "undefined" ? null : document;
}

function ensureHost(doc: Document): HTMLDivElement {
  const existing = doc.getElementById(HOST_ID);
  if (existing instanceof HTMLDivElement) return existing;
  const host = doc.createElement("div");
  host.id = HOST_ID;
  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.pointerEvents = "none";
  host.style.zIndex = String(WEB_SURFACE_PLANE.browser);
  doc.body.appendChild(host);
  return host;
}

/**
 * Creates (or reuses) the single embedded IDE guest. Parking an inactive page
 * keeps its editor session, unsaved buffers and extension host alive.
 */
export function ensureVscodiumWebview(
  key: string,
  input: { url: string; partition: string },
): HTMLElement | null {
  const doc = ownerDocument();
  if (!doc) return null;
  const existing = entries.get(key);
  if (existing) {
    if (existing.webview.getAttribute("src") !== input.url)
      existing.webview.setAttribute("src", input.url);
    return existing.webview;
  }
  const surface = doc.createElement("div");
  surface.setAttribute("data-amble-vscodium-surface", key);
  surface.style.position = "fixed";
  surface.style.pointerEvents = "auto";
  surface.style.overflow = "hidden";
  surface.style.display = "block";
  const webview = doc.createElement("webview");
  webview.setAttribute("partition", input.partition);
  webview.setAttribute("src", input.url);
  webview.setAttribute("spellcheck", "false");
  webview.style.width = "100%";
  webview.style.height = "100%";
  surface.appendChild(webview);
  ensureHost(doc).appendChild(surface);
  entries.set(key, { surface, webview });
  return webview;
}

/** Positions the guest over its pane, clipped to the visible workspace surface. */
export function presentVscodiumWebview(
  key: string,
  anchor: HTMLElement,
  clip: HTMLElement | null,
): void {
  const entry = entries.get(key);
  if (!entry) return;
  const anchorBounds = anchor.getBoundingClientRect();
  const clipBounds = clip?.getBoundingClientRect() ?? {
    left: 0,
    top: 0,
    width: window.innerWidth,
    height: window.innerHeight,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
  const left = Math.max(anchorBounds.left, clipBounds.left);
  const top = Math.max(anchorBounds.top, clipBounds.top);
  const right = Math.min(
    anchorBounds.left + anchorBounds.width,
    clipBounds.left + clipBounds.width,
  );
  const bottom = Math.min(
    anchorBounds.top + anchorBounds.height,
    clipBounds.top + clipBounds.height,
  );
  if (right <= left || bottom <= top) {
    parkVscodiumWebview(key);
    return;
  }
  entry.surface.setAttribute("aria-hidden", "false");
  entry.surface.style.left = `${Math.ceil(left)}px`;
  entry.surface.style.top = `${Math.ceil(top)}px`;
  entry.surface.style.width = `${Math.floor(right) - Math.ceil(left)}px`;
  entry.surface.style.height = `${Math.floor(bottom) - Math.ceil(top)}px`;
  entry.surface.style.pointerEvents = "auto";
}

/** Keeps the guest alive at a paintable 1x1 while its tab is not visible. */
export function parkVscodiumWebview(key: string): void {
  const entry = entries.get(key);
  if (!entry) return;
  entry.surface.setAttribute("aria-hidden", "true");
  entry.surface.style.left = "0px";
  entry.surface.style.top = "0px";
  entry.surface.style.width = "1px";
  entry.surface.style.height = "1px";
  entry.surface.style.pointerEvents = "none";
}

export function destroyVscodiumWebview(key: string): void {
  const entry = entries.get(key);
  if (!entry) return;
  entry.surface.remove();
  entries.delete(key);
}

export function hasVscodiumWebview(key: string): boolean {
  return entries.has(key);
}
