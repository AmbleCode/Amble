/**
 * A small, forgiving POSIX-shell reader for command classification. It is not a shell: it splits a
 * command into pipelines and simple commands, dequotes words, and pulls out the text a shell would
 * run later (command substitutions, process substitutions, heredoc bodies). Anything it cannot
 * read sets `complete: false` so callers never treat an unread command as clean.
 *
 * Written for Amble in TypeScript.
 */

/** Stands in for text a shell computes at run time (a substitution), so it never reads as literal. */
export const DYNAMIC = "\u0001";

export interface ShellWord {
  text: string;
  /** Part of the word came from a substitution, so its value is unknown. */
  dynamic: boolean;
}

export interface Redirect {
  /** `>`, `>>`, `>|`, `&>`, `&>>`, `>&`, `<`, `<>`, `<&`, `<<<` (here-string). */
  op: string;
  target: ShellWord | null;
}

export interface Heredoc {
  body: string;
  /** A quoted delimiter keeps the body literal; otherwise `$(...)` in it runs. */
  literal: boolean;
}

export interface SimpleCommand {
  words: ShellWord[];
  redirects: Redirect[];
  heredocs: Heredoc[];
  /** Scripts run by `$(...)`, backticks and `<(...)`/`>(...)` in this command. */
  substitutions: string[];
}

export interface Pipeline {
  commands: SimpleCommand[];
}

export interface ParseResult {
  pipelines: Pipeline[];
  complete: boolean;
}

const MAX_LENGTH = 200_000;

/** Joins backslash-newline pairs the way the shell does, leaving `\\` + newline alone. */
export function joinContinuations(text: string): string {
  return text.replace(/(?<!\\)((?:\\\\)*)\\\r?\n/g, "$1");
}

/**
 * Index of the `"` closing a double-quoted string whose body starts at `from` (or the string
 * length when unterminated), or -1 when a nested `$(` never closes.
 */
function skipDoubleQuoted(s: string, from: number): number {
  let i = from;
  while (i < s.length && s[i] !== '"') {
    if (s[i] === "\\") i += 1;
    else if (s[i] === "$" && s[i + 1] === "(") {
      const inner = matchParen(s, i + 2);
      if (inner === -1) return -1;
      i = inner;
    }
    i += 1;
  }
  return i;
}

/** Index of the `)` closing a `(` opened just before `from`, or -1. Honors quotes and nesting. */
function matchParen(s: string, from: number): number {
  let depth = 1;
  for (let i = from; i < s.length; i += 1) {
    const ch = s[i]!;
    if (ch === "\\") i += 1;
    else if (ch === "'") {
      const end = s.indexOf("'", i + 1);
      if (end === -1) return -1;
      i = end;
    } else if (ch === '"') {
      i = skipDoubleQuoted(s, i + 1);
      if (i === -1) return -1;
    } else if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function matchBacktick(s: string, from: number): number {
  for (let i = from; i < s.length; i += 1) {
    if (s[i] === "\\") i += 1;
    else if (s[i] === "`") return i;
  }
  return -1;
}

/** Scripts run by `$(...)` and backticks in text that is not itself parsed as commands. */
export function substitutionsIn(text: string): { scripts: string[]; complete: boolean } {
  const scripts: string[] = [];
  let complete = true;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch === "\\") i += 1;
    else if (ch === "$" && text[i + 1] === "(") {
      const end = matchParen(text, i + 2);
      if (end === -1) {
        complete = false;
        break;
      }
      scripts.push(text.slice(i + 2, end));
      i = end;
    } else if (ch === "`") {
      const end = matchBacktick(text, i + 1);
      if (end === -1) {
        complete = false;
        break;
      }
      scripts.push(text.slice(i + 1, end));
      i = end;
    }
  }
  return { scripts, complete };
}

const ANSI_ESCAPES: Record<string, string> = {
  n: "\n",
  t: "\t",
  r: "\r",
  a: "\u0007",
  b: "\b",
  e: "\u001b",
  E: "\u001b",
  f: "\f",
  v: "\v",
  "\\": "\\",
  "'": "'",
  '"': '"',
};

function decodeAnsiC(body: string): string {
  return body.replace(
    /\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|u[0-9a-fA-F]{1,4}|.)/g,
    (_m, esc: string) => {
      if (esc[0] === "x" && esc.length > 1) return String.fromCharCode(parseInt(esc.slice(1), 16));
      if (esc[0] === "u" && esc.length > 1) return String.fromCharCode(parseInt(esc.slice(1), 16));
      if (/^[0-7]+$/.test(esc)) return String.fromCharCode(parseInt(esc, 8) & 0xff);
      return ANSI_ESCAPES[esc] ?? esc;
    },
  );
}

/** The text with the contents of quoted strings blanked, so prose cannot look like syntax. */
export function maskQuoted(text: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote) {
      if (ch === "\\" && quote === '"') {
        out += "  ";
        i += 1;
      } else if (ch === quote) {
        quote = null;
        out += ch;
      } else out += ch === "\n" ? "\n" : " ";
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else if (ch === "\\") {
      out += ch + (text[i + 1] ?? "");
      i += 1;
    } else out += ch;
  }
  return out;
}

const SPACE = /[ \t\r\f\v]/;
const REDIRECT_OPS = ["&>>", "<<<", "<<-", "&>", ">>", ">&", ">|", "<<", "<>", "<&", ">", "<"];

interface AwaitingHeredoc {
  heredoc: Heredoc;
  delimiter: string;
  strip: boolean;
}

/** Mutable reader state shared by the step functions below. */
interface ParseState {
  s: string;
  i: number;
  /** Set by a step that cannot read further; the main loop stops. */
  done: boolean;
  complete: boolean;
  pipelines: Pipeline[];
  pipe: SimpleCommand[];
  cur: SimpleCommand;
  text: string;
  started: boolean;
  dynamic: boolean;
  wordQuoted: boolean;
  pending: { op: string } | null;
  awaiting: AwaitingHeredoc[];
}

function blank(): SimpleCommand {
  return { words: [], redirects: [], heredocs: [], substitutions: [] };
}

function endWord(st: ParseState): void {
  const quotedAny = st.wordQuoted;
  st.wordQuoted = false;
  if (!st.started) return;
  const word: ShellWord = { text: st.text, dynamic: st.dynamic };
  const pending = st.pending;
  if (pending) {
    if (pending.op === "<<" || pending.op === "<<-") {
      const heredoc: Heredoc = { body: "", literal: quotedAny };
      st.cur.heredocs.push(heredoc);
      st.awaiting.push({ heredoc, delimiter: st.text, strip: pending.op === "<<-" });
    } else st.cur.redirects.push({ op: pending.op, target: word });
    st.pending = null;
  } else st.cur.words.push(word);
  st.text = "";
  st.started = false;
  st.dynamic = false;
}

function endCommand(st: ParseState): void {
  endWord(st);
  st.pending = null;
  const cur = st.cur;
  if (cur.words.length || cur.redirects.length || cur.heredocs.length || cur.substitutions.length)
    st.pipe.push(cur);
  st.cur = blank();
}

function endPipeline(st: ParseState): void {
  endCommand(st);
  if (st.pipe.length) st.pipelines.push({ commands: st.pipe });
  st.pipe = [];
}

function add(st: ParseState, value: string): void {
  st.text += value;
  st.started = true;
}

function addSub(st: ParseState, script: string): void {
  st.cur.substitutions.push(script);
  st.text += DYNAMIC;
  st.dynamic = true;
  st.started = true;
}

/** Index of the closing `'` of an ANSI-C string whose body starts at `from`, or -1. */
function findAnsiCEnd(s: string, from: number): number {
  for (let j = from; j < s.length; j += 1) {
    if (s[j] === "\\") j += 1;
    else if (s[j] === "'") return j;
  }
  return -1;
}

/** `${...}` is kept as literal text up to the closing brace. */
function readBraceExpansion(st: ParseState): void {
  const end = st.s.indexOf("}", st.i);
  const stop = end === -1 ? st.s.length : end + 1;
  add(st, st.s.slice(st.i, stop));
  st.i = stop;
}

type Step = (st: ParseState, ch: string) => boolean;

const stepBackslash: Step = (st, ch) => {
  if (ch !== "\\") return false;
  add(st, st.s[st.i + 1] ?? "\\");
  st.wordQuoted = true;
  st.i += 2;
  return true;
};

const stepSingleQuote: Step = (st, ch) => {
  if (ch !== "'") return false;
  const { s, i } = st;
  const end = s.indexOf("'", i + 1);
  st.started = true;
  st.wordQuoted = true;
  if (end === -1) {
    st.complete = false;
    add(st, s.slice(i + 1));
    st.i = s.length;
  } else {
    add(st, s.slice(i + 1, end));
    st.i = end + 1;
  }
  return true;
};

const stepAnsiC: Step = (st, ch) => {
  if (ch !== "$" || st.s[st.i + 1] !== "'") return false;
  const { s, i } = st;
  const end = findAnsiCEnd(s, i + 2);
  st.wordQuoted = true;
  if (end === -1) {
    st.complete = false;
    add(st, s.slice(i + 2));
    st.i = s.length;
  } else {
    add(st, decodeAnsiC(s.slice(i + 2, end)));
    st.i = end + 1;
  }
  return true;
};

/** Aborts the reader at an unterminated substitution inside double quotes. */
function abortQuoted(st: ParseState): "abort" {
  st.complete = false;
  add(st, st.s.slice(st.i));
  st.i = st.s.length;
  return "abort";
}

/** One character inside double quotes. `closed` ends the string; `abort` ends the reader. */
function readDoubleQuotedChar(st: ParseState): "more" | "closed" | "abort" {
  const { s, i } = st;
  const c = s[i]!;
  if (c === "\\") {
    const next = s[i + 1] ?? "";
    add(st, '"\\$`'.includes(next) ? next : `\\${next}`);
    st.i += 2;
    return "more";
  }
  if (c === '"') {
    st.i += 1;
    return "closed";
  }
  if (c === "$" && s[i + 1] === "(") {
    const end = matchParen(s, i + 2);
    if (end === -1) return abortQuoted(st);
    addSub(st, s.slice(i + 2, end));
    st.i = end + 1;
    return "more";
  }
  if (c === "`") {
    const end = matchBacktick(s, i + 1);
    if (end === -1) return abortQuoted(st);
    addSub(st, s.slice(i + 1, end));
    st.i = end + 1;
    return "more";
  }
  if (c === "$" && s[i + 1] === "{") {
    readBraceExpansion(st);
    return "more";
  }
  add(st, c);
  st.i += 1;
  return "more";
}

const stepDoubleQuote: Step = (st, ch) => {
  const open = ch === '"' || (ch === "$" && st.s[st.i + 1] === '"');
  if (!open) return false;
  st.i += ch === '"' ? 1 : 2;
  st.started = true;
  st.wordQuoted = true;
  let closed = false;
  while (st.i < st.s.length) {
    const result = readDoubleQuotedChar(st);
    if (result === "more") continue;
    closed = result === "closed";
    break;
  }
  if (!closed) st.complete = false;
  return true;
};

const stepCommandSubstitution: Step = (st, ch) => {
  if (ch !== "$" || st.s[st.i + 1] !== "(") return false;
  const { s, i } = st;
  const end = matchParen(s, i + 2);
  if (end === -1) {
    st.complete = false;
    add(st, s.slice(i));
    st.done = true;
    return true;
  }
  addSub(st, s.slice(i + 2, end));
  st.i = end + 1;
  return true;
};

const stepBraceExpansion: Step = (st, ch) => {
  if (ch !== "$" || st.s[st.i + 1] !== "{") return false;
  readBraceExpansion(st);
  return true;
};

const stepBacktick: Step = (st, ch) => {
  if (ch !== "`") return false;
  const end = matchBacktick(st.s, st.i + 1);
  if (end === -1) {
    st.complete = false;
    st.done = true;
    return true;
  }
  addSub(st, st.s.slice(st.i + 1, end));
  st.i = end + 1;
  return true;
};

const stepComment: Step = (st, ch) => {
  if (ch !== "#" || st.started) return false;
  while (st.i < st.s.length && st.s[st.i] !== "\n") st.i += 1;
  return true;
};

const stepSpace: Step = (st, ch) => {
  if (!SPACE.test(ch)) return false;
  endWord(st);
  st.i += 1;
  return true;
};

/** Reads one heredoc body starting at the current index; the index lands after the delimiter. */
function readHeredocBody(st: ParseState, wait: AwaitingHeredoc): void {
  const { s } = st;
  const lines: string[] = [];
  while (st.i < s.length) {
    const stop = s.indexOf("\n", st.i);
    const line = stop === -1 ? s.slice(st.i) : s.slice(st.i, stop);
    st.i = stop === -1 ? s.length : stop + 1;
    const compare = wait.strip ? line.replace(/^\t+/, "") : line;
    if (compare === wait.delimiter) break;
    lines.push(compare);
  }
  // An unterminated heredoc still runs; only its edge is unknown.
  wait.heredoc.body = lines.join("\n");
}

const stepNewline: Step = (st, ch) => {
  if (ch !== "\n") return false;
  endPipeline(st);
  st.i += 1;
  for (const wait of st.awaiting.splice(0)) readHeredocBody(st, wait);
  return true;
};

const stepPipe: Step = (st, ch) => {
  if (ch !== "|") return false;
  if (st.s[st.i + 1] === "|") {
    endPipeline(st);
    st.i += 2;
  } else {
    endCommand(st);
    st.i += st.s[st.i + 1] === "&" ? 2 : 1;
  }
  return true;
};

const stepSeparator: Step = (st, ch) => {
  if (ch !== ";" && ch !== "(" && ch !== ")") return false;
  endPipeline(st);
  st.i += 1;
  return true;
};

const stepBackground: Step = (st, ch) => {
  if (ch !== "&" || st.s[st.i + 1] === ">") return false;
  endPipeline(st);
  st.i += st.s[st.i + 1] === "&" ? 2 : 1;
  return true;
};

const stepRedirect: Step = (st, ch) => {
  if (ch !== "<" && ch !== ">" && ch !== "&") return false;
  const { s, i } = st;
  // `N>` takes the digits just read as the file descriptor.
  if (st.started && /^\d+$/.test(st.text) && !st.dynamic && ch !== "&") {
    st.text = "";
    st.started = false;
  } else endWord(st);
  if ((ch === "<" || ch === ">") && s[i + 1] === "(") {
    const end = matchParen(s, i + 2);
    if (end === -1) {
      st.complete = false;
      st.done = true;
      return true;
    }
    // Process substitution: the inner script runs, the word is a path to its pipe.
    st.cur.substitutions.push(s.slice(i + 2, end));
    st.text = DYNAMIC;
    st.dynamic = true;
    st.started = true;
    st.i = end + 1;
    return true;
  }
  const op = REDIRECT_OPS.find((candidate) => s.startsWith(candidate, i)) ?? ch;
  st.pending = { op };
  st.i += op.length;
  return true;
};

/** Order matters: earlier steps claim characters before later, more general ones. */
const STEPS: readonly Step[] = [
  stepBackslash,
  stepSingleQuote,
  stepAnsiC,
  stepDoubleQuote,
  stepCommandSubstitution,
  stepBraceExpansion,
  stepBacktick,
  stepComment,
  stepSpace,
  stepNewline,
  stepPipe,
  stepSeparator,
  stepBackground,
  stepRedirect,
];

function stepOnce(st: ParseState): void {
  const ch = st.s[st.i]!;
  for (const step of STEPS) {
    if (step(st, ch)) return;
  }
  add(st, ch);
  st.i += 1;
}

export function parseShell(input: string): ParseResult {
  const withinLimit = input.length <= MAX_LENGTH;
  const st: ParseState = {
    s: joinContinuations(withinLimit ? input : input.slice(0, MAX_LENGTH)),
    i: 0,
    done: false,
    complete: withinLimit,
    pipelines: [],
    pipe: [],
    cur: blank(),
    text: "",
    started: false,
    dynamic: false,
    wordQuoted: false,
    pending: null,
    awaiting: [],
  };
  while (!st.done && st.i < st.s.length) stepOnce(st);
  endPipeline(st);
  for (const wait of st.awaiting.splice(0)) wait.heredoc.body = "";
  return { pipelines: st.pipelines, complete: st.complete };
}
