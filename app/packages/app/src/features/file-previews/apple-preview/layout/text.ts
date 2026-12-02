import {
  StyleHandle,
  tswpSchema,
  type TextStorage,
  type StyleRun,
  type ParagraphInfo,
  type ObjectStore,
  type CharacterFormatting,
  type ParagraphFormatting,
} from "cupertino-files";
import { APPLE_MAX_TEXT, ApplePreviewError } from "../errors";
import { characterCss, paragraphCss, escapeHtml } from "./styles";

const WORK_LIMIT = 200000;
const HTML_LIMIT = 24 * 1024 * 1024;
interface ResolvedStyle {
  character: CharacterFormatting;
  paragraph: ParagraphFormatting;
  depth: number;
}
const EMPTY_STYLE: ResolvedStyle = { character: {}, paragraph: {}, depth: 0 };
interface Anchor {
  start: number;
  end: number;
  objectId: bigint | undefined;
}
interface PreparedText {
  text: string;
  paragraphs: ParagraphInfo[];
  runs: StyleRun[];
  base: StyleRun[];
  anchors: Anchor[];
  bidi: { start: number; first: number }[];
  hasSheet: boolean;
}
type Step = "lookups" | "inheritance" | "indexEntries" | "cursorVisits" | "paragraphs" | "spans";
interface WorkStats {
  steps: number;
  lookups: number;
  inheritance: number;
  indexEntries: number;
  cursorVisits: number;
  paragraphs: number;
  spans: number;
  preparedStorages: number;
  indexedCharacters: number;
  renderedCharacters: number;
  outputCharacters: number;
}

/** One immutable-source renderer owns this cache and budget, shared by body/header/attachment uses. */
export class AppleTextWork {
  readonly store: ObjectStore;
  private readonly signal?: AbortSignal;
  private readonly texts = new WeakMap<object, PreparedText>();
  private readonly styles = new Map<bigint, ResolvedStyle>();
  private readonly characters = new Map<string, string>();
  private readonly paragraphs = new Map<string, string>();
  private readonly counts: WorkStats = {
    steps: 0,
    lookups: 0,
    inheritance: 0,
    indexEntries: 0,
    cursorVisits: 0,
    paragraphs: 0,
    spans: 0,
    preparedStorages: 0,
    indexedCharacters: 0,
    renderedCharacters: 0,
    outputCharacters: 0,
  };
  constructor(store: ObjectStore, signal?: AbortSignal) {
    this.store = store;
    this.signal = signal;
  }
  charge(kind: Step, amount = 1) {
    this.signal?.throwIfAborted();
    this.counts[kind] += amount;
    this.counts.steps += amount;
    if (this.counts.steps > WORK_LIMIT) throw new ApplePreviewError("APPLE_TOO_LARGE");
  }
  stats(): Readonly<WorkStats> {
    return { ...this.counts };
  }
  output(value: string): string {
    this.counts.outputCharacters += value.length;
    if (this.counts.outputCharacters > HTML_LIMIT) throw new ApplePreviewError("APPLE_TOO_LARGE");
    return value;
  }
  textLength(length: number) {
    this.counts.renderedCharacters += length;
    if (this.counts.renderedCharacters > HTML_LIMIT) throw new ApplePreviewError("APPLE_TOO_LARGE");
  }
  prepare(storage: TextStorage): PreparedText {
    if (storage.store !== this.store) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    this.charge("lookups");
    const cached = this.texts.get(storage.object);
    if (cached) return cached;
    const text = storage.text;
    if (text.length > APPLE_MAX_TEXT) throw new ApplePreviewError("APPLE_TOO_LARGE");
    this.counts.indexedCharacters += text.length;
    if (this.counts.indexedCharacters > APPLE_MAX_TEXT)
      throw new ApplePreviewError("APPLE_TOO_LARGE");
    const tables = [
      ...tswpSchema.OBJECT_TABLE_FIELDS,
      ...tswpSchema.STRING_TABLE_FIELDS,
      ...tswpSchema.PARA_DATA_TABLE_FIELDS,
    ];
    for (const field of tables) {
      this.charge("lookups");
      const entries =
        storage.object.message.getMessage(field)?.getMessages(tswpSchema.ATTR_TABLE_ENTRIES)
          .length ?? 0;
      // The public position validator walks these same entries; account before it does that work.
      this.charge("indexEntries", entries * 2);
    }
    if (storage.tablePositionViolation()) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const prepared = prepareText(storage, text, this);
    this.counts.preparedStorages++;
    this.texts.set(storage.object, prepared);
    return prepared;
  }
  resolve(id: bigint | undefined): ResolvedStyle {
    this.charge("lookups");
    if (id === undefined) return EMPTY_STYLE;
    const cached = this.styles.get(id);
    if (cached) return cached;
    this.charge("lookups");
    const object = this.store.object(id);
    if (!object) return EMPTY_STYLE;
    const chain: { id: bigint; value: ResolvedStyle }[] = [],
      seen = new Set<bigint>();
    let style: StyleHandle | undefined = new StyleHandle(this.store, object),
      result = EMPTY_STYLE;
    while (style) {
      this.charge("inheritance");
      if (seen.has(style.id)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
      if (chain.length >= 128) throw new ApplePreviewError("APPLE_TOO_LARGE");
      this.charge("lookups");
      const parent = this.styles.get(style.id);
      if (parent) {
        if (chain.length + parent.depth > 128) throw new ApplePreviewError("APPLE_TOO_LARGE");
        result = parent;
        break;
      }
      seen.add(style.id);
      chain.push({
        id: style.id,
        value: { character: style.character(), paragraph: style.paragraph(), depth: 1 },
      });
      this.charge("lookups");
      style = style.parent();
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      this.charge("inheritance");
      result = {
        character: Object.assign({}, result.character, chain[i].value.character),
        paragraph: Object.assign({}, result.paragraph, chain[i].value.paragraph),
        depth: result.depth + 1,
      };
      this.styles.set(chain[i].id, result);
    }
    return result;
  }
  character(
    paragraph: bigint | undefined,
    base: bigint | undefined,
    overlay: bigint | undefined,
  ): string {
    this.charge("lookups");
    const key = `${paragraph}/${base}/${overlay}`;
    const cached = this.characters.get(key);
    if (cached !== undefined) return cached;
    const formatting = Object.assign(
      {},
      this.resolve(paragraph).character,
      this.resolve(base).character,
      this.resolve(overlay).character,
    );
    const css = escapeHtml(characterCss(formatting));
    this.characters.set(key, css);
    return css;
  }
  paragraph(id: bigint | undefined): string {
    this.charge("lookups");
    const key = String(id);
    const cached = this.paragraphs.get(key);
    if (cached !== undefined) return cached;
    const css = escapeHtml(paragraphCss(this.resolve(id).paragraph));
    this.paragraphs.set(key, css);
    return css;
  }
}

function checkedRuns(
  runs: StyleRun[],
  length: number,
  carry: boolean,
  work: AppleTextWork,
): StyleRun[] {
  if (runs.length > 10000) throw new ApplePreviewError("APPLE_TOO_LARGE");
  let previous = -1,
    objectId: bigint | undefined;
  return runs.map((run) => {
    work.charge("indexEntries", 3);
    if (
      !Number.isInteger(run.start) ||
      !Number.isInteger(run.end) ||
      run.start < previous ||
      run.start < 0 ||
      run.end < run.start ||
      run.end > length
    )
      throw new ApplePreviewError("APPLE_LOAD_FAILED");
    previous = run.start;
    if (!carry || run.objectId !== undefined) objectId = run.objectId;
    return { start: run.start, end: run.end, objectId };
  });
}
function prepareText(storage: TextStorage, text: string, work: AppleTextWork): PreparedText {
  const paragraphs = storage.paragraphs(),
    attachments = storage.attachments();
  if (paragraphs.length > 10000 || attachments.length > 10000)
    throw new ApplePreviewError("APPLE_TOO_LARGE");
  work.charge("indexEntries", paragraphs.length + attachments.length * 3);
  const runs = checkedRuns(storage.characterStyleRuns(), text.length, false, work);
  const base = checkedRuns(
    storage.objectRuns(tswpSchema.Storage.TABLE_PARA_STYLE),
    text.length,
    true,
    work,
  );
  const anchors: Anchor[] = [];
  let previous = -1;
  for (const attachment of attachments) {
    if (
      !Number.isInteger(attachment.index) ||
      attachment.index < previous ||
      attachment.index < 0 ||
      attachment.index >= text.length
    )
      throw new ApplePreviewError("APPLE_LOAD_FAILED");
    const anchor = {
      start: attachment.index,
      end: attachment.index + 1,
      objectId: attachment.drawableId,
    };
    if (previous === attachment.index) anchors[anchors.length - 1] = anchor;
    else anchors.push(anchor);
    previous = attachment.index;
  }
  const bidi = directionRuns(storage, text.length, work);
  work.charge("lookups");
  return { text, paragraphs, runs, base, anchors, bidi, hasSheet: Boolean(storage.sheet()) };
}
function directionRuns(storage: TextStorage, length: number, work: AppleTextWork) {
  const entries =
    storage.object.message
      .getMessage(tswpSchema.Storage.TABLE_PARA_BIDI)
      ?.getMessages(tswpSchema.ATTR_TABLE_ENTRIES) ?? [];
  if (entries.length > 10000) throw new ApplePreviewError("APPLE_TOO_LARGE");
  let previous = -1;
  return entries.map((entry) => {
    work.charge("indexEntries", 3);
    const start = entry.getUint(tswpSchema.ENTRY_CHARACTER_INDEX) ?? 0;
    if (!Number.isInteger(start) || start < previous || start > length)
      throw new ApplePreviewError("APPLE_LOAD_FAILED");
    previous = start;
    return { start, first: Number(entry.getVarint(tswpSchema.ENTRY_PARA_FIRST) ?? 65535n) };
  });
}
function firstAfter<T>(
  items: readonly T[],
  position: number,
  value: (item: T) => number,
  work: AppleTextWork,
) {
  let low = 0,
    high = items.length;
  while (low < high) {
    work.charge("lookups");
    const middle = Math.floor((low + high) / 2);
    if (value(items[middle]) <= position) low = middle + 1;
    else high = middle;
  }
  return low;
}
/** Each seek does one initial binary lookup and then advances through its source once. */
class RunSweep<T extends { start: number }> {
  private index: number;
  constructor(
    private readonly items: readonly T[],
    position: number,
    private readonly work: AppleTextWork,
  ) {
    this.index = firstAfter(items, position, (item) => item.start, work) - 1;
  }
  at(position: number): T | undefined {
    this.work.charge("lookups");
    while (this.index + 1 < this.items.length && this.items[this.index + 1].start <= position) {
      this.work.charge("cursorVisits");
      this.index++;
    }
    return this.items[this.index];
  }
  next(): number {
    this.work.charge("lookups");
    return this.items[this.index + 1]?.start ?? Infinity;
  }
}
interface Sweeps {
  character: RunSweep<StyleRun>;
  base: RunSweep<StyleRun>;
  anchors: RunSweep<Anchor>;
  bidi: RunSweep<{ start: number; first: number }>;
}
function paragraphBody(
  prepared: PreparedText,
  paragraph: ParagraphInfo,
  from: number,
  to: number,
  sweeps: Sweeps,
  drawAttachment: (id: bigint) => string,
  work: AppleTextWork,
): string {
  const spans: string[] = [];
  let position = from;
  while (position < to) {
    work.charge("spans");
    const character = sweeps.character.at(position),
      base = sweeps.base.at(position),
      anchor = sweeps.anchors.at(position);
    let end = Math.min(to, sweeps.character.next(), sweeps.base.next(), sweeps.anchors.next());
    if (anchor?.start === position) end = Math.min(end, anchor.end);
    if (end <= position) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    if (anchor?.start === position && anchor.objectId !== undefined)
      spans.push(work.output(drawAttachment(anchor.objectId)));
    else {
      work.textLength(end - position);
      const value = escapeHtml(prepared.text.slice(position, end).replace(/[\n\r\f\uFFFC]$/g, ""));
      const css = work.character(
        paragraph.styleId,
        prepared.hasSheet ? base?.objectId : undefined,
        prepared.hasSheet ? character?.objectId : undefined,
      );
      spans.push(work.output(`<span style="${css}">${value}</span>`));
    }
    position = end;
  }
  return spans.join("") || "<br>";
}
export function renderStorage(
  storage: TextStorage,
  drawAttachment: (id: bigint) => string,
  start = 0,
  end?: number,
  work = new AppleTextWork(storage.store),
): string {
  const prepared = work.prepare(storage),
    from = Math.max(0, start),
    to = Math.min(end ?? prepared.text.length, prepared.text.length);
  if (!Number.isInteger(from) || !Number.isInteger(to) || to < from)
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  if (from === to) return "";
  const first = firstAfter(prepared.paragraphs, from, (paragraph) => paragraph.end, work);
  const sweeps: Sweeps = {
    character: new RunSweep(prepared.runs, from, work),
    base: new RunSweep(prepared.base, from, work),
    anchors: new RunSweep(prepared.anchors, from, work),
    bidi: new RunSweep(prepared.bidi, prepared.paragraphs[first]?.start ?? from, work),
  };
  const fragments: string[] = [];
  for (let index = first; index < prepared.paragraphs.length; index++) {
    const paragraph = prepared.paragraphs[index];
    if (paragraph.start >= to) break;
    work.charge("paragraphs");
    const body = paragraphBody(
      prepared,
      paragraph,
      Math.max(from, paragraph.start),
      Math.min(to, paragraph.end),
      sweeps,
      drawAttachment,
      work,
    );
    const direction = sweeps.bidi.at(paragraph.start)?.first;
    let dir = "auto";
    if (direction === 0) dir = "ltr";
    else if (direction === 1) dir = "rtl";
    fragments.push(
      work.output(`<p dir="${dir}" style="${work.paragraph(paragraph.styleId)}">`) +
        body +
        work.output("</p>"),
    );
  }
  return fragments.join("");
}
