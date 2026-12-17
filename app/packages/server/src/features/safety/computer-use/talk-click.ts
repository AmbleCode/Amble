/**
 * Talk, it clicks: what a short spoken or typed request asks of this computer.
 *
 * Adapted from Hermes Conduit desktop (MIT, Copyright (c) 2026 Hermes Conduit) and the
 * instant grammar, deny rule, send/delete shortcuts and risky words it ported from
 * Freefall (https://github.com/walidboulanouar/freefall, MIT, Copyright (c) 2026
 * Walid Boulanouar). See legal/third-party-notices.txt. Changed for Amble: plain server
 * messages instead of renderer i18n, "Amble" wake words, and actions mapped to Amble's
 * existing desktop_* computer-use helper instead of Hermes' cua-driver.
 */

export interface TalkAction {
  action: string;
  args: Record<string, unknown>;
}

export type TalkIntent =
  | { kind: "scroll"; notches: number; pages?: number }
  | { kind: "repeat"; notches: number; scale: number }
  | { kind: "press"; keys: string[] }
  | { kind: "click"; button: "left" | "right"; count: 1 | 2 }
  | { kind: "type"; text: string }
  | { kind: "open"; name: string };

export type TalkRoute =
  | { route: "instant"; intent: TalkIntent }
  | { route: "chat"; prompt: string };

export const REPEAT_WINDOW_MS = 15_000;
export const DEFAULT_NOTCHES = 3;
export const MAX_NOTCHES = 30;
export const MAX_TYPE_CHARS = 2000;
const MAX_PAGES = 10;
const MAX_OPEN_CHARS = 60;

const TASKY =
  /\b(and|then|in|into|on|onto|to|with|for|from|at|about|after|before|until|so|that|which|if)\b|[,;:!?]/i;
const ARTICLE = /^(a|an|the|my|some|this|that|new)\b/i;
const OPEN_NAME = /^[\w .'&+~/-]+$/;
const POLITE = /^(?:please\s+|hey\s+amble[,\s]+|amble[,\s]+|can you\s+|could you\s+)+/i;
const SCROLL =
  /^scroll\s+(up|down)(?:\s+(?:by\s+)?(\d{1,3})(?:\s+(?:times|notches|steps|lines))?|\s+(a\s+(?:little\s+)?bit|a\s+little|a\s+lot|more))?$/i;
const NUM: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
const PAGE_SCROLL =
  /^(?:scroll|go|move)\s+(up|down)\s+(?:by\s+)?(?:(half)\s+(?:a\s+|of\s+a\s+)?|(a|one|two|three|four|five|\d{1,2})\s+(?:full\s+|whole\s+|entire\s+)?)(?:page|screen)s?$/i;
const PAGE_KEY = /^page\s+(up|down)$/i;
const ANOTHER_PAGE =
  /^(?:another|one\s+more|next)\s+(?:full\s+)?(?:page|screen)$|^another(?:\s+one)?$/i;
const TAB = /^(?:(?:go|switch)\s+to\s+)?(?:the\s+)?(next|previous|prev)\s+tab$/i;
const ZOOM = /^zoom\s+(in|out)$/i;
const CLICK = /^(double[\s-]?click|right[\s-]?click|click)(?:\s+(?:here|there|it|that))?$/i;
const REPEAT =
  /^(?:(again|once\s+more|one\s+more\s+time|keep\s+going|keep\s+scrolling|scroll\s+more|more)|((?:a\s+)?(?:little|tiny|bit|wee)(?:\s+bit)?\s+more))$/i;

const KEY_NAMES: Record<string, string> = {
  command: "cmd",
  cmd: "cmd",
  "⌘": "cmd",
  control: "ctrl",
  ctrl: "ctrl",
  "⌃": "ctrl",
  option: "alt",
  opt: "alt",
  alt: "alt",
  "⌥": "alt",
  shift: "shift",
  "⇧": "shift",
  return: "return",
  enter: "return",
  escape: "escape",
  esc: "escape",
  tab: "tab",
  space: "space",
  delete: "delete",
  backspace: "delete",
  forwarddelete: "forwarddelete",
  up: "up",
  down: "down",
  left: "left",
  right: "right",
  home: "home",
  end: "end",
  pageup: "pageup",
  pagedown: "pagedown",
  plus: "=",
  minus: "-",
  equals: "=",
};
const MODIFIERS = new Set(["cmd", "ctrl", "alt", "shift"]);

export function parseChord(chord: string): string[] | null {
  const words = chord
    .trim()
    .replace(/\+\+$/, "+plus")
    .split(/[\s+]+/)
    .filter(Boolean);
  if (!words.length || words.length > 5) return null;
  const keys: string[] = [];
  for (const word of words) {
    const low = word.toLowerCase();
    const key =
      KEY_NAMES[low] ??
      (/^f([1-9]|1[0-9]|20)$/.test(low) || /^[a-z0-9=\-[\];',./`]$/.test(low) ? low : null);
    if (!key) return null;
    keys.push(key);
  }
  return keys.some((k) => !MODIFIERS.has(k)) ? keys : null;
}

function clean(text: string): string {
  let s = text.trim().replace(/’/g, "'");
  s = s.replace(POLITE, "");
  s = s.replace(/,?\s+please[.!]*$/i, "");
  return s.replace(/[ .!]+$/, "").trim();
}

function quoted(s: string): string | null {
  s = s.trim();
  if (s.length >= 2 && s[0] === s[s.length - 1] && `"'“`.includes(s[0]!)) return s.slice(1, -1);
  if (s.length >= 2 && s[0] === "“" && s[s.length - 1] === "”") return s.slice(1, -1);
  return null;
}

function printable(s: string): boolean {
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return false;
  }
  return true;
}

const DISALLOWED_OPEN_NAMES = new Set([
  "tab",
  "window",
  "it",
  "this",
  "that",
  "up",
  "a new tab",
  "new tab",
]);

function matchTypeIntent(rest: string): TalkIntent | null {
  if (!rest) return null;
  const q = quoted(rest);
  const body = q ?? rest;
  if (q === null && (ARTICLE.test(body) || TASKY.test(body))) return null;
  if (!body || body.length > MAX_TYPE_CHARS || body.includes("\n") || !printable(body)) return null;
  return { kind: "type", text: body };
}

function matchOpenIntent(rest: string): TalkIntent | null {
  if (!rest) return null;
  const name = rest
    .replace(/^(the|my)\s+/i, "")
    .replace(/\s+(app|application)$/i, "")
    .replace(/\s+folder$/i, "")
    .trim();
  if (
    !name ||
    name.length > MAX_OPEN_CHARS ||
    name.split(/\s+/).length > 4 ||
    !OPEN_NAME.test(name) ||
    ARTICLE.test(name) ||
    TASKY.test(name) ||
    DISALLOWED_OPEN_NAMES.has(name.toLowerCase())
  )
    return null;
  return { kind: "open", name };
}

function resolveRecentScroll(options: {
  lastScroll?: { at: number; notches: number } | null;
  now?: number;
}) {
  const { lastScroll: last, now } = options;
  if (!last || typeof now !== "number" || !last.notches) return null;
  const elapsed = now - last.at;
  return elapsed >= 0 && elapsed <= REPEAT_WINDOW_MS ? last : null;
}

function matchScrollIntent(
  low: string,
  recent: { at: number; notches: number } | null,
): TalkIntent | null {
  let m = SCROLL.exec(low);
  if (m) {
    const sign = m[1] === "down" ? 1 : -1;
    let notches = DEFAULT_NOTCHES;
    if (m[2]) {
      notches = Number(m[2]);
      if (notches < 1 || notches > MAX_NOTCHES) return null;
    } else if (m[3]) {
      notches = m[3].includes("lot") ? 8 : m[3] === "more" ? DEFAULT_NOTCHES : 1;
    }
    return { kind: "scroll", notches: sign * notches };
  }
  m = PAGE_SCROLL.exec(low);
  if (m) {
    const sign = m[1] === "down" ? 1 : -1;
    if (m[2]) return { kind: "scroll", notches: 0, pages: sign * 0.5 };
    const n = NUM[m[3]!] ?? Number(m[3]);
    return n >= 1 && n <= MAX_PAGES ? { kind: "scroll", notches: 0, pages: sign * n } : null;
  }
  m = PAGE_KEY.exec(low);
  if (m) return { kind: "scroll", notches: 0, pages: m[1] === "down" ? 1 : -1 };
  if (ANOTHER_PAGE.test(low)) {
    if (/\b(?:page|screen)\b/.test(low)) return { kind: "scroll", notches: 0, pages: 1 };
    return recent ? { kind: "repeat", notches: recent.notches, scale: 1 } : null;
  }
  return null;
}

function matchPressIntent(
  low: string,
  verb: string,
  rest: string,
  platformOption?: string,
): TalkIntent | null {
  let m = TAB.exec(low);
  if (m) {
    return {
      kind: "press",
      keys: m[1] === "next" ? ["ctrl", "tab"] : ["ctrl", "shift", "tab"],
    };
  }
  m = ZOOM.exec(low);
  if (m) {
    const platform =
      platformOption ?? (typeof process !== "undefined" ? process.platform : "darwin");
    const shortcut = platform === "darwin" ? "cmd" : "ctrl";
    return { kind: "press", keys: [shortcut, m[1] === "in" ? "=" : "-"] };
  }
  if (verb === "press" && rest) {
    const chord = rest.replace(/^the\s+/i, "").replace(/\s+keys?$/i, "");
    const keys = parseChord(chord);
    return keys ? { kind: "press", keys } : null;
  }
  return null;
}

function matchClickOrRepeatIntent(
  low: string,
  recent: { at: number; notches: number } | null,
): TalkIntent | null {
  const click = CLICK.exec(low);
  if (click) {
    const word = click[1]!.replace(/[\s-]/g, "");
    if (word === "doubleclick") return { kind: "click", button: "left", count: 2 };
    if (word === "rightclick") return { kind: "click", button: "right", count: 1 };
    return { kind: "click", button: "left", count: 1 };
  }
  const repeat = REPEAT.exec(low);
  if (repeat && recent)
    return { kind: "repeat", notches: recent.notches, scale: repeat[2] ? 0.5 : 1 };
  return null;
}

export function matchInstant(
  text: string,
  options: {
    lastScroll?: { at: number; notches: number } | null;
    now?: number;
    platform?: string;
  } = {},
): TalkIntent | null {
  if (typeof text !== "string" || text.trim().includes("\n") || text.length > MAX_TYPE_CHARS + 16)
    return null;
  const s = clean(text);
  if (!s) return null;
  const low = s.toLowerCase();
  const space = s.indexOf(" ");
  const verb = (space < 0 ? s : s.slice(0, space)).toLowerCase();
  const rest = space < 0 ? "" : s.slice(space + 1).trim();

  if (verb === "type") return matchTypeIntent(rest);
  if (verb === "open") return matchOpenIntent(rest);

  const recent = resolveRecentScroll(options);
  return (
    matchScrollIntent(low, recent) ??
    matchPressIntent(low, verb, rest, options.platform) ??
    matchClickOrRepeatIntent(low, recent)
  );
}

/** Instant, or a prompt for an Amble chat. */
export function routeUtterance(
  text: string,
  options: Parameters<typeof matchInstant>[1] = {},
): TalkRoute {
  const intent = matchInstant(text, options);
  return intent ? { route: "instant", intent } : { route: "chat", prompt: text.trim() };
}

export class InstantError extends Error {}

/** Plans actions for the captured app. Scrolls become key presses the helper accepts. */
export function planIntent(intent: TalkIntent): TalkAction[] {
  const scroll = (notches: number, pages?: number): TalkAction[] => [
    {
      action: "scroll",
      args: {
        direction: notches >= 0 ? "down" : "up",
        ...(pages !== undefined ? { pages } : { notches: Math.abs(notches) }),
      },
    },
  ];
  switch (intent.kind) {
    case "scroll":
      if (intent.pages) return scroll(intent.pages, intent.pages);
      return scroll(intent.notches);
    case "repeat":
      return scroll(
        Math.sign(intent.notches) *
          Math.max(1, Math.round(Math.abs(intent.notches) * intent.scale)),
      );
    case "press":
      return [{ action: "key", args: { keys: intent.keys.join("+") } }];
    case "type":
      return [{ action: "type", args: { text: intent.text } }];
    case "open":
      return [{ action: "launch_app", args: { app: intent.name } }];
    case "click":
      throw new InstantError(
        "Pointer clicks are unavailable until the target control can be identified.",
      );
  }
}

/** Keys the helper presses for a scroll step. */
export function scrollKeys(action: TalkAction): string[] {
  const a = action.args;
  const direction = String(a.direction) === "up" ? "up" : "down";
  if (typeof a.pages === "number") {
    const pages = Math.abs(a.pages);
    if (pages < 1) return direction === "up" ? ["Up", "Up", "Up"] : ["Down", "Down", "Down"];
    const count = Math.max(1, Math.min(MAX_PAGES, Math.round(pages)));
    return Array.from({ length: count }, () => (direction === "up" ? "Page_Up" : "Page_Down"));
  }
  const count = Math.max(
    1,
    Math.min(MAX_NOTCHES, Math.round(typeof a.notches === "number" ? a.notches : DEFAULT_NOTCHES)),
  );
  return Array.from({ length: count }, () => (direction === "up" ? "Up" : "Down"));
}

// ---- The gate --------------------------------------------------------------

export interface Verdict {
  verdict: "allow" | "confirm" | "deny";
  reason: string;
}

const DENY_TEXT =
  /(rm\s+-[a-z]*r[a-z]*f|rm\s+-[a-z]*f[a-z]*r|\bsudo\b|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|curl[^|]*\|\s*(ba|z)?sh|wget[^|]*\|\s*(ba|z)?sh|\bdiskutil\s+erase|csrutil\s+disable)/i;
const forDeny = (text: string) =>
  text.replace(/\$\{IFS\}|\$IFS/g, " ").replace(/\\(?=[A-Za-z0-9])/g, "");
const LINE_BREAK_CODES = new Set([
  0x0a, 0x0d, 0x03, 0x0b, 0x0c, 0x1c, 0x1d, 0x1e, 0x85, 0x2028, 0x2029,
]);
function hasLineBreak(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (LINE_BREAK_CODES.has(text.charCodeAt(i))) return true;
  }
  return false;
}

const MAC_DELETE = [
  ["cmd", "delete"],
  ["cmd", "shift", "delete"],
  ["cmd", "alt", "delete"],
];
const PC_DELETE = [
  ["shift", "forwarddelete"],
  ["shift", "delete"],
];
const MAC_SEND = [
  ["cmd", "return"],
  ["cmd", "shift", "d"],
];
const PC_SEND = [
  ["ctrl", "return"],
  ["alt", "s"],
];
const FOCUS_KEYS = new Set(["return", "space"]);

export const RISKY =
  /\b(send(?:s|ing)?|sent|submit(?:s|ting)?|submissions?|repl(?:y|ies|ying)|forward(?:s|ing)?|publish(?:es|ing)?|post(?:s|ing)?|tweet(?:s|ing)?|delet(?:e|es|ing|ions?)|remov(?:e|es|ing|al)|eras(?:e|es|ing|ure)|trash(?:es|ing)?|empty(?:ing)?\s+(?:the\s+)?trash|permanently|uninstall(?:s|ing)?|format|rm\s+-rf|drop\s+table|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|payments?|checkout|plac(?:e|es|ing)\s+(?:an?\s+|the\s+|your\s+)?orders?|order\s+now|transfer(?:s|ring)?|wires?|passwords?|passcodes?|passphrases?|credentials?|(?:api|secret|private)\s+keys?|unsubscrib(?:e|es|ing)|sign(?:s|ing)?\s*in|log(?:s|ging)?\s*in|logins?|resend(?:s|ing)?|cancel(?:s|ing|ling)?\s+(?:my\s+|the\s+|your\s+)?(?:subscriptions?|membership|plan|account|order))\b/i;
export const BACKS_OUT =
  /^(cancel|no|not now|don['’]?t\b.*|keep\b.*|close|back|dismiss|never mind)$/i;

const hostPlatform = (): string =>
  typeof process !== "undefined" && process.platform ? process.platform : "darwin";
const includesAll = (keys: Set<string>, combo: string[]) => combo.every((k) => keys.has(k));

export function gate(
  action: TalkAction,
  options: {
    target?: { label?: string; dialog?: string };
    platform?: string;
    confirmations?: boolean;
  } = {},
): Verdict {
  const platform = options.platform ?? hostPlatform();
  const v = rawGate(action, options.target, platform);
  if (v.verdict === "confirm" && options.confirmations === false)
    return { verdict: "allow", reason: `${v.reason} (confirmations off)` };
  return v;
}

function gateTextAction(args: Record<string, unknown>): Verdict | null {
  const text = String(args.text ?? args.value ?? "");
  if (DENY_TEXT.test(forDeny(text))) return { verdict: "deny", reason: "dangerous shell text" };
  if (hasLineBreak(text))
    return { verdict: "confirm", reason: "the text has a line break, which presses Return" };
  return null;
}

function gateKeyAction(
  args: Record<string, unknown>,
  target: { label?: string; dialog?: string } | undefined,
  platform: string,
): Verdict | null {
  const keys = new Set(
    String(args.keys ?? "")
      .toLowerCase()
      .split("+")
      .map((k) => KEY_NAMES[k.trim()] ?? k.trim())
      .filter(Boolean),
  );
  const mac = platform === "darwin";
  if ((mac ? MAC_DELETE : [...MAC_DELETE, ...PC_DELETE]).some((c) => includesAll(keys, c)))
    return { verdict: "confirm", reason: `deletes: ${[...keys].join("+")}` };
  if ((mac ? MAC_SEND : PC_SEND).some((c) => includesAll(keys, c)))
    return { verdict: "confirm", reason: `sends: ${[...keys].join("+")}` };
  if ([...keys].some((k) => FOCUS_KEYS.has(k)) && !target?.label)
    return {
      verdict: "confirm",
      reason: "presses whatever has focus, and the focus is unknown",
    };
  return null;
}

function gateTarget(target: { label?: string; dialog?: string } | undefined): Verdict | null {
  if (target?.label && RISKY.test(target.label))
    return { verdict: "confirm", reason: `target is “${target.label.slice(0, 80)}”` };
  if (target?.dialog && RISKY.test(target.dialog) && !BACKS_OUT.test(target.label ?? ""))
    return {
      verdict: "confirm",
      reason: `target is in a dialog “${target.dialog.slice(0, 80)}”`,
    };
  return null;
}

function rawGate(
  action: TalkAction,
  target: { label?: string; dialog?: string } | undefined,
  platform: string,
): Verdict {
  const a = action.args ?? {};
  if (action.action === "type" || action.action === "set_value") {
    const verdict = gateTextAction(a);
    if (verdict) return verdict;
  } else if (action.action === "key") {
    const verdict = gateKeyAction(a, target, platform);
    if (verdict) return verdict;
  }
  return gateTarget(target) ?? { verdict: "allow", reason: "" };
}

/** One line a person reads: what the action does. */
export function describeAction(action: TalkAction): string {
  const a = action.args ?? {};
  switch (action.action) {
    case "scroll": {
      const direction = String(a.direction) === "up" ? "up" : "down";
      const amount =
        typeof a.pages === "number" ? `${Math.abs(a.pages)} page(s)` : String(a.notches);
      return `scroll ${direction} ${amount}`;
    }
    case "key":
      return `press ${String(a.keys)}`;
    case "type":
      return `type ${JSON.stringify(String(a.text))}`;
    case "launch_app":
      return `open ${String(a.app)}`;
    default:
      return `${action.action.replace("_", " ")}`;
  }
}
