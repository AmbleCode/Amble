import { strToU8, zipSync } from "fflate";
import type { AppBugReport } from "./types";

/** Explicit fields only; no DOM, URL, logs, credentials or source metadata. */
export function formatAppBugReport(report: AppBugReport): string {
  return [
    `# App problem: ${report.app}`,
    "",
    `Preview session: ${report.context.previewSession}`,
    `Host observed: ${new Date(report.context.observedAt).toISOString()}`,
    "Build/content revision: unknown (content may change during this session).",
    ...(report.device
      ? [
          `Client reported: ${report.device.platform}${report.device.clientVersion ? ` · Amble ${report.device.clientVersion}` : ""}`,
          `Preview viewport: ${report.device.viewport.width} × ${report.device.viewport.height}`,
          ...(report.device.clientWindow
            ? [
                `Client window: ${report.device.clientWindow.width} × ${report.device.clientWindow.height} (${report.device.clientWindow.width >= report.device.clientWindow.height ? "landscape" : "portrait"})`,
              ]
            : []),
        ]
      : []),
    "",
    "## Steps to reproduce",
    report.steps,
    "",
    "## Expected",
    report.expected,
    "",
    "## Actual",
    report.actual,
    "",
    report.screenshot ? "Selected image: app.jpg (included in ZIP only)." : "No image selected.",
    "Local export. This report contains user-written text; inspect it before sharing.",
    "",
  ].join("\n");
}

export function buildAppBugReportArchive(report: AppBugReport, image?: Uint8Array): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "report.json": strToU8(JSON.stringify(report, null, 2)),
    "report.md": strToU8(formatAppBugReport(report)),
  };
  if (report.screenshot && image) files["app.jpg"] = image;
  return zipSync(files);
}
