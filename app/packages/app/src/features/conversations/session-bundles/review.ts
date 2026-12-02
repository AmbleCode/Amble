import type { SessionBundle } from "./format";

/** Display-only reading of an already validated, redacted bundle. Never executes or resolves anything. */
export interface ReviewEntry {
  label: string;
  /** Collapsed single-paragraph text for scanning a selection list. */
  snippet: string;
  /** The full redacted entry text for the read-only reference. */
  text: string;
  /** Pretty-printed tool event JSON, shown as inert code instead of prose. */
  structured: string | null;
  time: string;
}

export interface ReviewEvidence {
  command: string;
  status: string;
  exitCode: number | null;
}

export interface BundleReview {
  title: string;
  source: string;
  exportedAt: string;
  entries: ReviewEntry[];
  partial: boolean;
  selectionDescription: string;
  handoff: string | null;
  evidence: ReviewEvidence[];
  /** null when not included or not the host's structured file list. */
  changedFiles: string[] | null;
  diffIncluded: boolean;
  redactions: number;
}

const KIND_LABELS: Record<string, string> = {
  user_message: "User",
  assistant_message: "Assistant",
  reasoning: "Reasoning",
  tool_call: "Tool",
};
const SNIPPET_LENGTH = 180;

function readJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function humanizeKind(kind: string): string {
  // Imported kinds are arbitrary strings; never read an inherited key such as "constructor".
  if (Object.hasOwn(KIND_LABELS, kind)) return KIND_LABELS[kind];
  const words = kind.replace(/[_-]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Entry";
}

function collapse(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > SNIPPET_LENGTH ? `${flat.slice(0, SNIPPET_LENGTH - 1)}…` : flat;
}

export function formatReviewTime(value: string, withDate = false): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return new Date(time).toLocaleString(undefined, {
    ...(withDate ? { month: "short", day: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
  });
}

function describeEntry(entry: SessionBundle["transcript"][number]): ReviewEntry {
  let label = humanizeKind(entry.kind);
  let snippet = entry.text;
  let structured: string | null = null;
  // Tool events are inert JSON text; show their name and command, never interpret them.
  const tool = entry.kind === "tool_call" ? record(readJson(entry.text)) : null;
  if (tool) {
    if (typeof tool.name === "string" && tool.name) label = `Tool · ${tool.name}`;
    const detail = record(tool.detail);
    const command = typeof detail?.command === "string" ? detail.command : null;
    const status = typeof tool.status === "string" ? tool.status : null;
    snippet = [command, status].filter(Boolean).join(" — ") || label;
    structured = JSON.stringify(tool, null, 2);
  }
  return {
    label,
    snippet: collapse(snippet),
    text: entry.text,
    structured,
    time: formatReviewTime(entry.timestamp),
  };
}

export function reviewTranscript(transcript: SessionBundle["transcript"]): ReviewEntry[] {
  return transcript.map(describeEntry);
}

function describeEvidence(raw: string): ReviewEvidence | null {
  const value = record(readJson(raw));
  if (!value || typeof value.command !== "string") return null;
  return {
    command: value.command,
    status: typeof value.status === "string" ? value.status : "unknown",
    exitCode: typeof value.exitCode === "number" ? value.exitCode : null,
  };
}

function describeDiff(diff: string | null): string[] | null {
  if (diff === null) return null;
  const files = readJson(diff);
  if (!Array.isArray(files)) return null;
  return files
    .map((file) => record(file)?.path)
    .filter((path): path is string => typeof path === "string");
}

/** Read the exact serialized preview. A preview that is not a bundle yields null. */
export function reviewSessionBundle(preview: string | null): BundleReview | null {
  if (!preview) return null;
  const bundle = record(readJson(preview)) as SessionBundle | null;
  if (!bundle || !Array.isArray(bundle.transcript)) return null;
  return {
    title: bundle.title || "Untitled conversation",
    source: [bundle.provider, bundle.model].filter(Boolean).join(" · "),
    exportedAt: formatReviewTime(bundle.exportedAt, true),
    entries: reviewTranscript(bundle.transcript),
    partial: bundle.selection?.partial === true,
    selectionDescription: bundle.selection?.description ?? "",
    handoff: bundle.transcript.find((entry) => entry.kind === "handoff_summary")?.text ?? null,
    evidence: (bundle.verification ?? [])
      .map(describeEvidence)
      .filter((item): item is ReviewEvidence => item !== null),
    changedFiles: describeDiff(bundle.workingTreeDiff),
    diffIncluded: bundle.workingTreeDiff !== null,
    redactions: bundle.redactions ?? 0,
  };
}

/** Split a model error of the form `CODE: message` into display parts with recovery copy. */
export function describeBundleError(
  error: string,
  source?: "directory" | "read" | "summary" | "copy" | "import" | null,
): {
  code: string;
  title: string;
  description: string;
} {
  const separator = error.indexOf(": ");
  const code = separator > 0 ? error.slice(0, separator) : "SESSION_BUNDLE_READ_FAILED";
  const message = separator > 0 ? error.slice(separator + 2) : error;
  if ((source === "read" || source === "summary") && code === "SESSION_BUNDLE_INVALID")
    return {
      code,
      title: "Couldn't prepare this export",
      description: "Try again or choose another conversation. Nothing was copied.",
    };
  if ((source === "read" || source === "summary") && code === "SESSION_BUNDLE_TOO_LARGE")
    return {
      code,
      title: "Too large to export",
      description:
        "This handoff exceeds the supported size. Leave out uncommitted changes or choose another conversation.",
    };
  const copy: Record<string, { title: string; description: string }> = {
    SESSION_BUNDLE_SUMMARY_UNAVAILABLE: {
      title: "Summary generation unavailable",
      description:
        "Use Transcript reference, or update this computer and reconnect. No handoff was copied.",
    },
    SESSION_BUNDLE_SUMMARY_FAILED: {
      title: "Couldn't generate the handoff",
      description:
        "The summary task failed, needed input, or returned an incomplete summary. Try generating again or use Transcript reference. No handoff was copied.",
    },
    SESSION_BUNDLE_INVALID: {
      title: "Not a supported session handoff",
      description: "Paste the complete JSON copied from Session handoff export.",
    },
    SESSION_BUNDLE_TOO_LARGE: {
      title: "Too large to open",
      description:
        "Session handoffs are limited to 2 MiB. Export fewer entries or leave out uncommitted changes.",
    },
    SESSION_BUNDLE_COPY_FAILED: {
      title: "Couldn't copy to the clipboard",
      description: "Nothing was copied. Try again, or select the exact JSON below and copy it.",
    },
  };
  if (source === "directory" && code === "SESSION_BUNDLE_READ_FAILED")
    return {
      code,
      title: "Couldn't load conversations",
      description: "Check access and the computer connection, then try again.",
    };
  const known = Object.hasOwn(copy, code) ? copy[code] : undefined;
  return {
    code,
    title: known?.title ?? "Couldn't read this conversation",
    description: known?.description ?? message,
  };
}
