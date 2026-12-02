import type { PreviewDiagnosticEntry } from "@getpaseo/protocol/client-preview";

/**
 * Plain-language descriptions for the codes the preview pipeline can report.
 * Unknown codes still render; they just have no curated explanation.
 */
const DESCRIPTIONS: Record<string, string> = {
  PREVIEW_WEB_HTTP_FAILED: "The app answered with an HTTP error status.",
  PREVIEW_WEB_RESOURCE_FAILED: "A page resource could not be loaded.",
  PREVIEW_WEB_RENDERER_GONE: "The preview renderer stopped and the viewer closed.",
  PREVIEW_TLS_REJECTED: "The private preview transport could not be trusted.",
  PREVIEW_NAVIGATION_BLOCKED: "The app tried to leave its own origin.",
  RUNTIME_CAPABILITY_DENIED: "The app requested a capability the viewer does not grant.",
  GENERATED_APP_CONSOLE_ERROR: "The app logged an error to the console.",
  GENERATED_APP_CONSOLE_WARNING: "The app logged a warning to the console.",
  PREVIEW_MOBILE_OPEN_FAILED: "The viewer could not open on this device.",
  PREVIEW_MOBILE_STATUS_FAILED: "The preview status check failed.",
  PREVIEW_MOBILE_STREAM_FAILED: "A preview frame stream failed.",
};

export function describePreviewCode(code: string): string {
  return DESCRIPTIONS[code] ?? "The preview reported this code.";
}

/** Guided leads with the plain sentence; Developer leads with the raw code. */
export function previewErrorPrimaryText(code: string, guided: boolean): string {
  return guided ? describePreviewCode(code) : code;
}

function clockTime(occurredAt: number): string {
  const date = new Date(occurredAt);
  return Number.isNaN(date.getTime()) ? "--:--:--" : date.toLocaleTimeString();
}

function detail(entry: PreviewDiagnosticEntry): string {
  const parts: string[] = [entry.source];
  if (entry.status !== undefined) parts.push(`status ${entry.status}`);
  if (entry.line !== undefined) parts.push(`line ${entry.line}`);
  return parts.join(", ");
}

/** Format the recent preview diagnostics as text suitable for an agent attachment. */
export function formatPreviewDiagnostics(entries: readonly PreviewDiagnosticEntry[]): string {
  if (entries.length === 0) return "";
  const lines = entries.map(
    (entry) => `- ${clockTime(entry.occurredAt)} ${entry.level} ${entry.code} (${detail(entry)})`,
  );
  return [`Recent app preview errors (${entries.length}):`, ...lines].join("\n");
}
