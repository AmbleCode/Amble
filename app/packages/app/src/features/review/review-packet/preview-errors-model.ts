import {
  getWorkspacePreviewErrorEvidence,
  type PreviewErrorEvidence,
  type PreviewErrorObservation,
} from "@/features/app-development/preview-error-evidence";

export const REVIEW_PREVIEW_SOURCE_LIMIT = 8;
export const REVIEW_PREVIEW_OBSERVATION_LIMIT = 40;
export interface ReviewPreviewSource {
  label: string;
  availability: PreviewErrorEvidence["availability"];
  reason: string | null;
  observations: PreviewErrorObservation[];
  dropped: number;
  omittedObservations: number;
}
export interface ReviewPreviewErrors {
  capturedAt: string;
  sources: ReviewPreviewSource[];
  omittedSources: number;
  omittedObservations: number;
  dropped: number;
  assessment: "observed-errors-only";
}
const safeSummary =
  /^(?:TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError|Error): (?:Cannot read properties of a missing value|Network request failed|Hydration mismatch|Module resolution failed|Unexpected token|Undefined reference|Console error observed)\. Details redacted\.$/;
const count = (value: number) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
function observation(item: PreviewErrorObservation): PreviewErrorObservation | null {
  if (
    item.code !== "PREVIEW_CONSOLE_ERROR_OBSERVED" ||
    typeof item.observedAt !== "string" ||
    !Number.isFinite(Date.parse(item.observedAt))
  )
    return null;
  return {
    observedAt: new Date(item.observedAt).toISOString(),
    code: "PREVIEW_CONSOLE_ERROR_OBSERVED",
    message:
      typeof item.message === "string" && safeSummary.test(item.message)
        ? item.message
        : "Preview console error observed; details redacted.",
    line:
      typeof item.line === "number" &&
      Number.isSafeInteger(item.line) &&
      item.line > 0 &&
      item.line < 1_000_000
        ? item.line
        : null,
  };
}
function reason(source: PreviewErrorEvidence): string | null {
  if (source.availability === "available") return null;
  if (source.availability === "paused") return "PREVIEW_ERROR_EVIDENCE_PAUSED";
  if (source.reason?.startsWith("PREVIEW_ERROR_EVIDENCE_STOPPED:"))
    return "PREVIEW_ERROR_EVIDENCE_STOPPED";
  return "PREVIEW_ERROR_EVIDENCE_UNAVAILABLE";
}
/** Snapshot only the exact workspace's public collector records; never export internal scope IDs or cwd. */
export function captureReviewPreviewErrors(
  scope: { serverId: string; workspaceId: string; cwd: string },
  capturedAt: string,
): ReviewPreviewErrors {
  const all = getWorkspacePreviewErrorEvidence(scope);
  const rank = { available: 0, paused: 1, unavailable: 2 };
  const selected = all
    .map((source, index) => ({ source, index }))
    .sort((a, b) => rank[a.source.availability] - rank[b.source.availability] || b.index - a.index)
    .slice(0, REVIEW_PREVIEW_SOURCE_LIMIT)
    .map((entry) => entry.source);
  let remaining = REVIEW_PREVIEW_OBSERVATION_LIMIT;
  const sources = selected.map((source, index) => {
    const eligible = source.observations.map(observation).filter((item) => item !== null);
    const take = Math.min(remaining, eligible.length);
    const observations = take ? eligible.slice(-take) : [];
    remaining -= take;
    return {
      label: `Preview ${index + 1}`,
      availability: source.availability,
      reason: reason(source),
      observations,
      dropped: count(source.dropped),
      omittedObservations: source.observations.length - observations.length,
    };
  });
  const retained = sources.reduce((total, source) => total + source.observations.length, 0);
  return {
    capturedAt,
    sources,
    omittedSources: all.length - sources.length,
    omittedObservations:
      all.reduce((total, source) => total + source.observations.length, 0) - retained,
    dropped: all.reduce((total, source) => total + count(source.dropped), 0),
    assessment: "observed-errors-only",
  };
}
export function previewErrorDraft(evidence: ReviewPreviewErrors): string {
  const observations = evidence.sources.flatMap((source) =>
    source.observations.map((item) => ({ label: source.label, item })),
  );
  if (!observations.length) throw new Error("PREVIEW_ERROR_SELECTION_EMPTY");
  return [
    "Investigate these recorded local preview errors. Reproduce and verify the affected app after any changes.",
    `Captured: ${evidence.capturedAt}. These are redacted historical console observations, not a passing or failing health check.`,
    ...observations.map(
      ({ label, item }) =>
        `- ${label}: ${item.code} at ${item.observedAt}${item.line !== null ? `, line ${item.line}` : ""}: ${item.message}`,
    ),
    `Omitted records: ${evidence.omittedObservations}; collector-dropped records: ${evidence.dropped}.`,
    "This context is for an unsent draft; no repair has run.",
  ].join("\n");
}
