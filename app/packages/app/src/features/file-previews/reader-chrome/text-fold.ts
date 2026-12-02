/** Case- and diacritic-folded text whose positions map back to the original string. */
export interface FoldedText {
  folded: string;
  /** For each folded UTF-16 index, the start of the original character that produced it. */
  starts: Uint32Array;
  /** For each folded UTF-16 index, the end (exclusive) of the original character. */
  ends: Uint32Array;
}

const COMBINING_MARKS = /\p{M}/gu;

/** Fold one character. Marks are dropped after decomposition; the result may be empty. */
export function foldCharacter(character: string): string {
  return character.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase();
}

/**
 * Fold `text` and remember where each folded unit came from. Folding can shorten or
 * lengthen a character (a lone combining mark vanishes, `İ` becomes `i`), so offsets in
 * the folded string must never be used on the original directly. Synchronous: use it for
 * short strings such as labels; `foldTextSliced` is for document blocks.
 */
export function foldText(text: string): FoldedText {
  const state = newFold();
  for (const character of text) appendCharacter(state, character);
  return finishFold(state);
}

export interface FoldSlicing {
  /** True when the current slice has used its time budget. Checked every few hundred characters. */
  shouldYield(): boolean;
  /** Hands control back to the host; resolves when work may continue. */
  yieldToHost(): Promise<void>;
  /** Stop folding when this returns true; the partial result is discarded by the caller. */
  aborted?(): boolean;
}

const CHECK_EVERY = 256;

/**
 * `foldText` for large blocks: it checks the budget every 256 characters and yields inside
 * the block, so one long block cannot stall input. Returns null when `aborted` turned true.
 */
export async function foldTextSliced(
  text: string,
  slicing: FoldSlicing,
): Promise<FoldedText | null> {
  const state = newFold();
  let sinceCheck = 0;
  for (const character of text) {
    appendCharacter(state, character);
    sinceCheck += character.length;
    if (sinceCheck >= CHECK_EVERY) {
      sinceCheck = 0;
      if (slicing.aborted?.()) return null;
      if (slicing.shouldYield()) {
        await slicing.yieldToHost();
        if (slicing.aborted?.()) return null;
      }
    }
  }
  return finishFold(state);
}

/** Fold a query. Edge whitespace is not part of a search. */
export function foldQuery(query: string): string {
  let folded = "";
  for (const character of query.trim()) folded += foldCharacter(character);
  return folded;
}

/** Original-string range for a folded range, or null when the folded range is empty. */
export function originalRange(
  fold: FoldedText,
  foldedStart: number,
  foldedEnd: number,
): { start: number; end: number } | null {
  if (foldedEnd <= foldedStart || foldedEnd > fold.starts.length) return null;
  return { start: fold.starts[foldedStart], end: fold.ends[foldedEnd - 1] };
}

interface FoldState {
  parts: string[];
  starts: number[];
  ends: number[];
  offset: number;
}

const newFold = (): FoldState => ({ parts: [], starts: [], ends: [], offset: 0 });

function appendCharacter(state: FoldState, character: string): void {
  const next = state.offset + character.length;
  const piece = foldCharacter(character);
  for (let i = 0; i < piece.length; i += 1) {
    state.starts.push(state.offset);
    state.ends.push(next);
  }
  state.parts.push(piece);
  state.offset = next;
}

function finishFold(state: FoldState): FoldedText {
  return {
    folded: state.parts.join(""),
    starts: Uint32Array.from(state.starts),
    ends: Uint32Array.from(state.ends),
  };
}
