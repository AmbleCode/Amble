import type { PreviewReportContext } from "@getpaseo/protocol/preview-report-context";

/** Project only noncredential facts; never serialize the private lease/runtime. */
export function previewReportContext(
  previewSession: string,
  observedAt: number,
): PreviewReportContext {
  return {
    version: 1,
    previewSession,
    observedAt,
    build: { state: "unknown" },
  };
}
