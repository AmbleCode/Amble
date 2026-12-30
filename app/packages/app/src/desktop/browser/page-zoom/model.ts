// Zoom steps and the per-site key are adapted from Hermes Agent (MIT, Copyright (c)
// 2025 Nous Research): apps/desktop/electron/preview-page-zoom.ts.

export const DEFAULT_PAGE_ZOOM = 100;

/** The steps every browser offers. */
export const PAGE_ZOOM_STEPS = [
  25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500,
];

export type PageZoomAction = "zoom-in" | "zoom-out" | "zoom-reset";

export function nextPageZoom(percent: number, action: PageZoomAction): number {
  if (action === "zoom-reset") return DEFAULT_PAGE_ZOOM;
  if (action === "zoom-in") {
    return PAGE_ZOOM_STEPS.find((step) => step > percent) ?? PAGE_ZOOM_STEPS.at(-1)!;
  }
  let previous = PAGE_ZOOM_STEPS[0]!;
  for (const step of PAGE_ZOOM_STEPS) {
    if (step < percent) previous = step;
  }
  return previous;
}

/** What a zoom is remembered for: the host, as in browsers, or the file. */
export function pageZoomSite(url: string): string {
  try {
    const { hostname, pathname, protocol } = new URL(url);
    if (protocol === "about:") return "";
    return hostname || `${protocol}${pathname}`;
  } catch {
    return "";
  }
}

/** Zoom is kept per browser profile, so one profile never changes another. */
export function pageZoomKey(input: {
  url: string;
  profileId?: string;
  profilePartition?: string;
}): string | null {
  const site = pageZoomSite(input.url);
  if (!site) return null;
  const jar = input.profilePartition
    ? `${PRIVATE_PREFIX}${input.profilePartition}`
    : (input.profileId ?? "default");
  return `${jar}\n${site}`;
}

const PRIVATE_PREFIX = "private:";

/** Private preview sessions are never written to disk. */
export function persistablePageZooms(bySite: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(bySite).filter(([key]) => !key.startsWith(PRIVATE_PREFIX)),
  );
}
