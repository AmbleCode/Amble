import type { Download } from "./download-store";

/** Saved completions and failures stay available until the person dismisses them. */
export function shouldAutoDismissDownload(download: Pick<Download, "status">): boolean {
  return download.status === "cancelled" || download.status === "handed-off";
}
