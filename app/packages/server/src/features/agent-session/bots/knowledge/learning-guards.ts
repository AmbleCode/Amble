import type { SongResearchCapture } from "@getpaseo/protocol/song-knowledge";
import { maskCredentials } from "../run-audit/redact.js";

/**
 * Guards for the scheduled learning analyst (Stage 4, slice 2). Pure and host-side: the analyst
 * is an ordinary agent, so every bound lives here, not in its prompt. The analyst only proposes;
 * the Owner approves each proposal through `decide_proposal`, which no agent can call.
 */
export const LEARNING_EVIDENCE_MAX_CAPTURES = 12;
export const LEARNING_EVIDENCE_MAX_BRIEF = 6000;
export const LEARNING_EVIDENCE_MAX_SOURCES = 8;
export const LEARNING_EVIDENCE_MAX_EXCERPT = 600;
export const LEARNING_EVIDENCE_MAX_BYTES = 64 * 1024;
/** New analyst proposals per learner conversation per run window (a run is well under the window). */
export const LEARNING_RUN_PROPOSAL_CAP = 3;
export const LEARNING_RUN_WINDOW_MS = 30 * 60 * 1000;
/** Unreviewed analyst proposals per learner; the Owner reviews before more accumulate. */
export const LEARNING_PENDING_CAP = 10;

/**
 * Teach a Bot (Stage 8, slice 1). The Owner's teaching text reaches the Bot as an ordinary message
 * the Owner sends; the Bot saves it as a research capture whose query starts with this marker and
 * then proposes from it. The marker only ever makes the guards stricter (a Bot that leaves it out
 * is an ordinary Bot proposing from its own work, as before). Keep equal to the app's
 * `TEACH_CAPTURE_MARKER` (`app/.../knowledge/teach/model.ts`); a test on each side pins it.
 */
export const TEACH_CAPTURE_MARKER = "Owner teaching: ";
/** The longest teaching text a capture may hold; the app bounds it lower. */
export const TEACH_BRIEF_MAX = 6000;

export const isTaughtQuery = (query: string): boolean => query.startsWith(TEACH_CAPTURE_MARKER);

/** Credential-shaped text anywhere in a draft's text fields. */
export function draftHasCredential(draft: {
  title: string;
  query: string;
  brief: string;
  limitations: string[];
  sources: Array<{ title: string; excerpt: string }>;
}): boolean {
  return [
    draft.title,
    draft.query,
    draft.brief,
    ...draft.limitations,
    ...draft.sources.flatMap((source) => [source.title, source.excerpt]),
  ].some(hasCredential);
}

export function hasCredential(value: string): boolean {
  return maskCredentials(value) !== value;
}

export function normalizeForDedupe(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

const clip = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max).trimEnd()}...` : value;

/** Credential-masked, length-bounded copy for the analyst. Stored captures and digests are untouched. */
export function boundEvidence(captures: SongResearchCapture[]): {
  captures: SongResearchCapture[];
  truncated: boolean;
} {
  let truncated = false;
  const bound = (value: string, max: number) => {
    const masked = maskCredentials(value);
    if (masked.length > max) truncated = true;
    return clip(masked, max);
  };
  const out: SongResearchCapture[] = [];
  let bytes = 0;
  for (const capture of captures.slice(-LEARNING_EVIDENCE_MAX_CAPTURES)) {
    if (capture.draft.sources.length > LEARNING_EVIDENCE_MAX_SOURCES) truncated = true;
    const next: SongResearchCapture = {
      ...capture,
      draft: {
        ...capture.draft,
        query: bound(capture.draft.query, 1000),
        brief: bound(capture.draft.brief, LEARNING_EVIDENCE_MAX_BRIEF),
        sources: capture.draft.sources.slice(0, LEARNING_EVIDENCE_MAX_SOURCES).map((source) =>
          Object.assign({}, source, {
            title: bound(source.title, 300),
            excerpt:
              typeof source.excerpt === "string"
                ? bound(source.excerpt, LEARNING_EVIDENCE_MAX_EXCERPT)
                : source.excerpt,
          }),
        ),
        limitations: capture.draft.limitations.map((row) => bound(row, 1000)),
      },
    };
    const size = Buffer.byteLength(JSON.stringify(next));
    if (bytes + size > LEARNING_EVIDENCE_MAX_BYTES) {
      truncated = true;
      break;
    }
    bytes += size;
    out.push(next);
  }
  if (out.length < Math.min(captures.length, LEARNING_EVIDENCE_MAX_CAPTURES)) truncated = true;
  return { captures: out, truncated };
}

/** Time-boxed in-memory counter. A restart resets it; the persistent pending cap still holds. */
export class LearningRunLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();
  constructor(private readonly now: () => number) {}
  /** Returns false (and counts nothing) when the learner already used its run budget. */
  take(agentId: string): boolean {
    const now = this.now();
    const row = this.windows.get(agentId);
    if (!row || now - row.start >= LEARNING_RUN_WINDOW_MS) {
      this.windows.set(agentId, { start: now, count: 1 });
      return true;
    }
    if (row.count >= LEARNING_RUN_PROPOSAL_CAP) return false;
    row.count++;
    return true;
  }
}
