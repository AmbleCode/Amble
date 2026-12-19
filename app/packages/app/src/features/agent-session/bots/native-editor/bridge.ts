/** Local document messages only. This bridge has no host, filesystem or provider RPC. */
export const EDITOR_MAX_CONTENT = 100000;
const MAX_MESSAGE = EDITOR_MAX_CONTENT * 6 + 4096;
export interface EditorSnapshot {
  id: string;
  revision: number;
  content: string;
}
export interface EditorTheme {
  foreground: string;
  muted: string;
  background: string;
  border: string;
  highlight: string;
  fontFamily: string;
  monoFamily: string;
  fontSize: number;
  smallSize: number;
}
export interface EditorConfiguration {
  version: 1;
  session: string;
  pageId: string;
  generation: number;
  revision: number;
  acknowledgedSequence: number;
  content: string;
  source: boolean;
  theme: EditorTheme;
}
interface Envelope {
  version: 1;
  session: string;
  pageId: string;
  generation: number;
  revision: number;
  sequence: number;
}
export type EditorEventPayload =
  | { type: "change"; content: string }
  | { type: "save" }
  | { type: "link"; href: string }
  | { type: "height"; height: number }
  | { type: "notice"; message: string };
export type EditorEvent = Envelope & EditorEventPayload;
const integer = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;
function parse(raw: string): Record<string, unknown> | null {
  if (raw.length > MAX_MESSAGE) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
export function isEditorReady(raw: string, session: string): boolean {
  const value = parse(raw);
  return value?.version === 1 && value.session === session && value.type === "ready";
}
export function editorLinkKind(href: string): "page" | "external" | null {
  if (
    href.length > 2048 ||
    [...href].some((character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127)
  )
    return null;
  if (/^\/?#\/spaces\/[^/?#]+(?:\/pages\/[^/?#]+)?$/u.test(href)) return "page";
  // COMPAT(dotsBotsRouteRedirect): old saved page links may still carry /dots.
  if (href.startsWith("/bots?") || href.startsWith("/dots?")) {
    try {
      const url = new URL(href, "https://song.invalid");
      if (
        url.origin === "https://song.invalid" &&
        (url.pathname === "/bots" || url.pathname === "/dots") &&
        (url.searchParams.get("space") || url.searchParams.get("specialist"))
      )
        return "page";
    } catch {
      return null;
    }
  }
  try {
    const url = new URL(href);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password)
      return "external";
  } catch {
    /* A partial or non-network link is not an operation. */
  }
  return null;
}
export function editorInjection(configuration: EditorConfiguration): string {
  const json = JSON.stringify(configuration)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `window.__lyreSongEditor?.receive(${json});true;`;
}
function validEventPayload(
  value: Record<string, unknown>,
): value is Record<string, unknown> & EditorEventPayload {
  switch (value.type) {
    case "change":
      return typeof value.content === "string" && value.content.length <= EDITOR_MAX_CONTENT;
    case "save":
      return true;
    case "link":
      return typeof value.href === "string" && !!editorLinkKind(value.href);
    case "height":
      return (
        typeof value.height === "number" &&
        Number.isFinite(value.height) &&
        value.height >= 100 &&
        value.height <= 4000
      );
    case "notice":
      return typeof value.message === "string" && value.message.length <= 500;
    default:
      return false;
  }
}
/** Reject old pages, remounted WebViews, external replacements and reordered events. */
export class EditorSession {
  generation = 1;
  sequence = 0;
  revision: number;
  content: string;
  private observed: EditorSnapshot;
  private pending: string[] = [];
  constructor(
    readonly session: string,
    snapshot: EditorSnapshot,
  ) {
    this.observed = { ...snapshot };
    this.revision = snapshot.revision;
    this.content = snapshot.content;
  }
  reconcile(snapshot: EditorSnapshot): boolean {
    if (
      snapshot.id === this.observed.id &&
      snapshot.revision === this.observed.revision &&
      snapshot.content === this.observed.content
    )
      return false;
    const echo = this.pending.indexOf(snapshot.content);
    if (
      snapshot.id === this.observed.id &&
      snapshot.revision >= this.observed.revision &&
      (snapshot.content === this.content || echo >= 0)
    ) {
      this.observed = { ...snapshot };
      this.pending = snapshot.content === this.content ? [] : this.pending.slice(echo + 1);
      return false;
    }
    this.observed = { ...snapshot };
    this.revision = snapshot.revision;
    this.content = snapshot.content;
    this.generation += 1;
    this.sequence = 0;
    this.pending = [];
    return true;
  }
  configuration(source: boolean, theme: EditorTheme): EditorConfiguration {
    return {
      version: 1,
      session: this.session,
      pageId: this.observed.id,
      generation: this.generation,
      revision: this.revision,
      acknowledgedSequence: this.sequence,
      content: this.content,
      source,
      theme,
    };
  }
  accept(raw: string): EditorEvent | null {
    const value = parse(raw);
    if (
      !value ||
      value.version !== 1 ||
      value.session !== this.session ||
      value.pageId !== this.observed.id ||
      value.generation !== this.generation ||
      value.revision !== this.revision ||
      !integer(value.sequence) ||
      value.sequence !== this.sequence + 1
    )
      return null;
    if (!validEventPayload(value)) return null;
    this.sequence = value.sequence;
    if (value.type === "change") {
      this.content = value.content as string;
      this.pending.push(this.content);
      if (this.pending.length > 128) this.pending.shift();
    }
    return {
      ...value,
      version: 1,
      session: this.session,
      pageId: this.observed.id,
      generation: this.generation,
      revision: this.revision,
      sequence: this.sequence,
    };
  }
}
