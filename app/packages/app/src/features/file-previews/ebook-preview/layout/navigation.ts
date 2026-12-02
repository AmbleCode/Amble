/**
 * The publication's own document may never navigate the frame anywhere. Only the blank document it
 * was loaded as, and a fragment inside it, are allowed; every other target (http, https, file,
 * data, blob, javascript, intent, app schemes, relative paths) is refused. Used by the native
 * WebView's navigation hook; the web iframe has no navigation grant at all (`sandbox=""`).
 */
const OWN_DOCUMENT = /^about:(?:blank|srcdoc)(?:#[\w\-:.%]*)?$/i;
const FRAGMENT = /^#[\w\-:.%]*$/;

export function allowLayoutNavigation(url: string): boolean {
  return url === "" || OWN_DOCUMENT.test(url) || FRAGMENT.test(url);
}

/** Opaque origin, no scripts, no forms, no popups, no top navigation, no same-origin. */
export const FRAME_SANDBOX = "";
export const FRAME_REFERRER = "no-referrer";

/** Fixed pages are scaled down to fit, never up. */
export function fitScale(available: number, pageWidth: number): number {
  if (!Number.isFinite(available) || available <= 0 || pageWidth <= 0) return 1;
  return Math.min(1, Math.max(0.1, available / pageWidth));
}
