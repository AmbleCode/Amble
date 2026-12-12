// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/**
 * Live dictation draft. While the microphone is open the composer shows what has been recognised
 * so far, so the sentence can be watched forming and then edited or sent.
 *
 * The session remembers the draft as it was when recording began (`base`) and the text it last
 * wrote (`written`). A partial transcript always replaces the previous partial: the draft is
 * `base` + the newest partial, never an accumulation. If the person edits the draft while
 * recording, the draft no longer equals `written`; the session then stops writing ("diverged")
 * and leaves their text alone, and the final transcript is appended the way it always was.
 *
 * Pure functions only: the composer owns the state and the side effects.
 */

export interface LiveDictationSession {
  /** The draft exactly as it was before recording. */
  base: string;
  /** The last draft text this session wrote, or null before the first partial. */
  written: string | null;
  /** The newest partial this session actually wrote into the draft (unmerged). */
  partial: string;
  /** The person edited the draft during recording; the session no longer writes. */
  diverged: boolean;
  /** Recognition failed after some text had been written; that text stays in the draft. */
  failed: boolean;
}

export function beginLiveDictation(draft: string): LiveDictationSession {
  return { base: draft, written: null, partial: "", diverged: false, failed: false };
}

/** `base` followed by `text`, separated by one space when the draft does not already end in whitespace. */
export function mergeIntoDraft(base: string, text: string): string {
  const spoken = text.trim();
  if (!spoken) return base;
  const pad = base.length > 0 && !/\s$/.test(base) ? " " : "";
  return `${base}${pad}${spoken}`;
}

function hasDiverged(session: LiveDictationSession, currentDraft: string): boolean {
  return session.diverged || (session.written !== null && currentDraft !== session.written);
}

export interface LiveStep {
  session: LiveDictationSession;
  /** The draft to write, or null when the draft must be left as it is. */
  draft: string | null;
}

/** A newer partial transcript arrived. It replaces the previous partial. */
export function applyLivePartial(
  session: LiveDictationSession,
  currentDraft: string,
  partial: string,
): LiveStep {
  if (hasDiverged(session, currentDraft)) {
    return { session: { ...session, diverged: true }, draft: null };
  }
  // The draft was changed before the first partial (typing while the microphone warmed up).
  if (session.written === null && currentDraft !== session.base) {
    return { session: { ...session, diverged: true }, draft: null };
  }
  const next = mergeIntoDraft(session.base, partial);
  if (next === currentDraft && session.written !== null) {
    return { session: { ...session, partial }, draft: null };
  }
  return { session: { ...session, written: next, partial }, draft: next };
}

/**
 * The final transcript arrived. Returns the draft the transcript should be applied to, so the
 * live partial is replaced rather than duplicated. Normally that is the pre-recording draft.
 * If the person edited the draft meanwhile, their draft is kept and only the partial text we
 * wrote is taken back out of it (when it can still be found).
 */
export function settleLiveDictation(session: LiveDictationSession, currentDraft: string): string {
  if (!hasDiverged(session, currentDraft)) return session.base;
  const spoken = session.partial.trim();
  const at = spoken ? currentDraft.lastIndexOf(spoken) : -1;
  if (at < 0) return currentDraft;
  const before = currentDraft.slice(0, at).replace(/[ \t]+$/, "");
  const after = currentDraft.slice(at + spoken.length).replace(/^[ \t]+/, "");
  return before && after && !/\s$/.test(before) ? `${before} ${after}` : `${before}${after}`;
}

/** Recording was cancelled: restore the draft exactly as it was, unless the person edited it. */
export function cancelLiveDictation(
  session: LiveDictationSession,
  currentDraft: string,
): string | null {
  if (hasDiverged(session, currentDraft)) return null;
  return currentDraft === session.base ? null : session.base;
}

/** Recognition failed. Whatever was recognised stays in the draft. */
export function failLiveDictation(session: LiveDictationSession): LiveDictationSession {
  return { ...session, failed: true };
}

/** Number of words in what this session added to the draft, for a one-line announcement. */
export function countSpokenWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}
