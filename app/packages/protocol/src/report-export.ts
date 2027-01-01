// Markdown report export to Word or PDF (Amble-owned). messages.ts imports these
// and adds them to its unions.
import { z } from "zod";

export const ReportExportFormatSchema = z.enum(["docx", "pdf"]);
export type ReportExportFormat = z.infer<typeof ReportExportFormatSchema>;

export type ReportExportError =
  | "python_missing"
  | "python_docx_missing"
  | "pypdf_missing"
  | "libreoffice_missing"
  | "failed";

// COMPAT(markdownReportExport): added 2026-12-30, gated on
// server_info.features.markdownReportExport. Remove the gate after 2027-06-30.
export const ReportExportRequestSchema = z.object({
  type: z.literal("fs.report.export.request"),
  cwd: z.string(),
  path: z.string(),
  content: z.string().max(1024 * 1024),
  format: ReportExportFormatSchema,
  requestId: z.string(),
});
export const ReportExportResponseSchema = z.object({
  type: z.literal("fs.report.export.response"),
  payload: z.object({
    requestId: z.string(),
    /** The written file, relative to `cwd`. Null when nothing was written. */
    path: z.string().nullable(),
    /** A ReportExportError; a string so a newer host can add one. */
    error: z.string().nullable(),
    detail: z.string().nullable(),
  }),
});
