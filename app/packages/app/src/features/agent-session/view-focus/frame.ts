import type { ViewFocusRegion } from "@getpaseo/protocol/browser-automation/view-focus";

/** Frame source-image coordinates, including letterboxing or Fill cropping. Self-contained for native page generation. */
export function frameDesktopRegion(
  region: ViewFocusRegion,
  viewport: { width: number; height: number },
  source: { width: number; height: number },
  fit: "contain" | "cover" = "contain",
) {
  if (
    ![viewport.width, viewport.height, source.width, source.height].every(
      (n) => Number.isFinite(n) && n > 0,
    )
  )
    return null;
  const base = (fit === "cover" ? Math.max : Math.min)(
    viewport.width / source.width,
    viewport.height / source.height,
  );
  const width = source.width * base,
    height = source.height * base;
  const scale = Math.min(
    4,
    Math.max(
      1,
      Math.min(viewport.width / (region.width * width), viewport.height / (region.height * height)),
    ),
  );
  const limitX = Math.max(0, (width * scale - viewport.width) / 2);
  const limitY = Math.max(0, (height * scale - viewport.height) / 2);
  return {
    scale,
    x: Math.max(-limitX, Math.min(limitX, (0.5 - region.x - region.width / 2) * width * scale)),
    y: Math.max(-limitY, Math.min(limitY, (0.5 - region.y - region.height / 2) * height * scale)),
  };
}
