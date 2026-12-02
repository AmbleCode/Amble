import { lazy, Suspense } from "react";
const Viewer = lazy(() => import("./thumbnail-view"));

export function SpreadsheetThumbnail({ bytes, filename }: { bytes: Uint8Array; filename: string }) {
  return (
    <Suspense fallback={null}>
      <Viewer bytes={bytes} filename={filename} />
    </Suspense>
  );
}
