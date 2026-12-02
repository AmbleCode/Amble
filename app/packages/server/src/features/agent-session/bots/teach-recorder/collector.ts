import { z } from "zod";
import type { RawEvent } from "./redaction.js";

/**
 * The page-side collector for Teach a Bot (ADR-0162, ADR-0182). It is delivered through the existing
 * browser broker `evaluate` command, so no desktop or browser-automation protocol change exists. It
 * listens only for trusted (`isTrusted`) events, so a script on the page, or a Bot action, cannot add a
 * step as if the Owner did it.
 *
 * Portions of the selector ranking and accessible-name order Copyright (c) 2026 CopilotKit
 * (MIT; the ranking cites Playwright's selector generator scores). See
 * `legal/third-party-notices.txt`. No field value is ever read into a name,
 * hint or selector; the host re-applies every masking rule (`redaction.ts`) to what this returns.
 */

const SCRIPT = String.raw`() => {
  const KEY = __KEY__;
  const ACTION = __ACTION__;
  const MAX_EVENTS = 120;
  const SENS = /password|pass[-_ ]?phrase|secret|token|one.time|verification|credit.card|security.code|passcode|card.?(?:number|num|no)(?![a-z])|cardholder|card.?verification|(?:^|[^a-z])(?:cc-|(?:cvc|cvv|csc|pin|otp)(?![a-z]))|api[-_ ]?key|\bssn\b|social[-_ ]?security|routing[-_ ]?number|account[-_ ]?number|\biban\b|\b2fa\b|\bmfa\b/i;
  const SENS_AC = /(current-password|new-password|one-time-code|cc-)/i;
  const TEST_ATTRIBUTES = ["data-testid", "data-test-id", "data-test", "data-qa", "data-cy", "data-qa-id", "data-testing", "data-e2e", "data-automation-id", "data-test-selector"];
  const CLICKED_BY_TEXT = new Set(["button", "link", "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "option", "checkbox", "radio", "switch", "treeitem"]);
  const NAMED_BY_CONTENT = new Set(["button", "cell", "checkbox", "columnheader", "gridcell", "heading", "link", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "radio", "row", "rowheader", "switch", "tab", "tooltip", "treeitem", "listitem"]);
  const MAX_CSS_DEPTH = 5;
  const cap = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const attr = (el, a) => { try { return el.getAttribute(a) || ""; } catch (e) { return ""; } };
  const labelText = (el) => { try { return el.labels && el.labels.length ? Array.from(el.labels).map((l) => l.textContent || "").join(" ") : (el.closest("label") ? el.closest("label").textContent || "" : ""); } catch (e) { return ""; } };
  const isField = (el) => { const tag = el.tagName; return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (el.matches && el.matches('[contenteditable]:not([contenteditable="false"])')); };
  const isText = (el) => {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT") return !/^(checkbox|radio|button|submit|reset|image|file|range|color)$/i.test(el.type || "text");
    return el.isContentEditable === true;
  };
  const inputTypeOf = (el) => {
    const tag = el.tagName;
    if (tag === "INPUT") return cap(el.type || "text", 20);
    if (tag === "TEXTAREA") return "textarea";
    if (tag === "SELECT") return el.multiple ? "select-multiple" : "select-one";
    if (el.isContentEditable) return "contenteditable";
    return "";
  };
  const meta = (el) => {
    const m = {
      inputType: inputTypeOf(el), autocomplete: cap(attr(el, "autocomplete"), 40), fieldName: cap(attr(el, "name"), 60),
      fieldId: cap(el.id, 60), placeholder: cap(attr(el, "placeholder"), 80),
      label: cap(attr(el, "aria-label") || labelText(el), 80),
    };
    m.sensitive = String(m.inputType).toLowerCase() === "password" || SENS_AC.test(m.autocomplete) ||
      [m.fieldName, m.fieldId, m.placeholder, m.label].some((t) => SENS.test(t));
    return m;
  };
  const roleOf = (el) => {
    const explicit = cap(attr(el, "role"), 40);
    if (explicit) return explicit;
    const tag = el.tagName.toLowerCase();
    if (tag === "a") return el.hasAttribute("href") ? "link" : "";
    if (tag === "button" || tag === "summary") return "button";
    if (tag === "textarea") return "textbox";
    if (tag === "select") return el.multiple || el.size > 1 ? "listbox" : "combobox";
    if (tag === "input") {
      const t = (el.type || "text").toLowerCase();
      if (t === "checkbox" || t === "radio") return t;
      if (t === "range") return "slider";
      if (t === "number") return "spinbutton";
      if (t === "search") return "searchbox";
      if (t === "hidden") return "";
      if (t === "button" || t === "submit" || t === "reset" || t === "image") return "button";
      return "textbox";
    }
    if (el.isContentEditable) return "textbox";
    const implicit = { option: "option", img: "img", h1: "heading", h2: "heading", h3: "heading", h4: "heading", h5: "heading", h6: "heading", li: "listitem", nav: "navigation", form: "form", table: "table", dialog: "dialog" };
    return implicit[tag] || "";
  };
  const visibleText = (el, max) => {
    if (isField(el)) return "";
    const parts = []; let length = 0;
    try {
      const walker = document.createTreeWalker(el, typeof window !== "undefined" && window.NodeFilter ? window.NodeFilter.SHOW_TEXT : 4);
      for (let node = walker.nextNode(); node && length <= max; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (parent && (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName) || parent.closest('[hidden], [aria-hidden="true"]'))) continue;
        const text = (node.nodeValue || "").trim();
        if (!text) continue;
        parts.push(text); length += text.length + 1;
      }
    } catch (e) { /* a text node from another world */ }
    return cap(parts.join(" "), max);
  };
  const nameOf = (el) => {
    const by = attr(el, "aria-labelledby");
    if (by) {
      const text = cap(by.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || "").join(" "), 80);
      if (text) return text;
    }
    const aria = cap(attr(el, "aria-label"), 80);
    if (aria) return aria;
    if (isField(el)) {
      const label = cap(labelText(el), 80);
      if (label) return label;
    } else {
      const role = roleOf(el);
      const text = !role || NAMED_BY_CONTENT.has(role) ? visibleText(el, 60) : "";
      if (text) return text;
    }
    for (const a of ["placeholder", "title", "alt"]) { const text = cap(attr(el, a), 80); if (text) return text; }
    if (el.tagName === "INPUT" && /^(button|submit|reset)$/i.test(el.type)) return cap(el.value, 80);
    return "";
  };
  const isGuidLike = (id) => {
    let last, transitions = 0;
    for (const c of id) {
      if (c === "-" || c === "_") continue;
      const type = c >= "a" && c <= "z" ? "lower" : c >= "A" && c <= "Z" ? "upper" : c >= "0" && c <= "9" ? "digit" : "other";
      if (type === "lower" && last === "upper") { last = type; continue; }
      if (last && last !== type) transitions += 1;
      last = type;
    }
    return transitions >= id.length / 4;
  };
  const isGeneratedId = (id) => id.length > 64 || /[:]/.test(id) || /\d{4,}/.test(id) || /(?=[0-9a-f]*\d)[0-9a-f]{8,}/i.test(id) || /^(?:ember|ext-gen|yui_|gwt-|mui-|radix-|headlessui-|react-aria|rc-|downshift-|uid-|id-)/i.test(id) || isGuidLike(id);
  const cssIdent = (text) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(text) : text.replace(/[^a-zA-Z0-9_-]/g, (c) => "\\" + c));
  const rootOf = (el) => { const root = el.getRootNode(); return root && (root.nodeType === 9 || root.nodeType === 11) ? root : null; };
  const quote = (text) => '"' + text.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  const findsOnly = (el, selector) => { try { const found = rootOf(el) && rootOf(el).querySelectorAll(selector); return !!found && found.length === 1 && found[0] === el; } catch (e) { return false; } };
  const anchorOf = (el) => {
    for (const a of TEST_ATTRIBUTES) {
      const value = attr(el, a);
      const selector = value ? "[" + a + "=" + quote(value) + "]" : "";
      if (selector && findsOnly(el, selector)) return selector;
    }
    const id = attr(el, "id");
    if (id && !isGeneratedId(id)) return "#" + cssIdent(id);
    return "";
  };
  const cssPath = (el) => {
    const parts = []; let current = el;
    while (current && parts.length < MAX_CSS_DEPTH) {
      if (parts.length > 0) { const anchor = anchorOf(current); if (anchor) { parts.unshift(anchor); return parts.join(" > "); } }
      const tag = current.localName;
      const parent = current.parentElement;
      if (!parent) { parts.unshift(tag); break; }
      const same = Array.from(parent.children).filter((child) => child.localName === tag);
      parts.unshift(same.length > 1 ? tag + ":nth-of-type(" + (same.indexOf(current) + 1) + ")" : tag);
      current = parent;
    }
    return parts.join(" > ");
  };
  const volatilePart = (part) => part.length > 64 || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part) || /^[0-9a-f]{16,}$/i.test(part) || /^\d{10,}$/.test(part) || (part.length >= 8 && isGuidLike(part));
  const VOLATILE_PARAMS = /^(?:_|t|ts|cb|sid|code|state|nonce|sig|signature|expires?|timestamp|session(?:_?id)?|(?:access_|auth_|id_|refresh_)?token|auth|key|api_?key|jsessionid|phpsessid)$/i;
  const stableHref = (el) => {
    const raw = (attr(el, "href") || "").trim();
    if (!raw || raw === "#" || raw.length > 200) return "";
    let url; try { url = new URL(raw, document.baseURI); } catch (e) { return ""; }
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    if (url.username || url.password) return "";
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.some((s) => volatilePart(s))) return "";
    for (const pair of url.searchParams) if (VOLATILE_PARAMS.test(pair[0]) || volatilePart(pair[1])) return "";
    return raw;
  };
  const selectorsOf = (el, role, name, live) => {
    const echoes = (text) => live.length >= 3 && text.indexOf(live) !== -1;
    const candidates = [];
    const add = (by, selector, score, unique) => candidates.push({ by, selector, score: unique ? score : score + 10000 });
    for (const a of TEST_ATTRIBUTES) {
      const value = attr(el, a);
      if (!value || echoes(value)) continue;
      const selector = "[" + a + "=" + quote(value) + "]";
      add("testid", selector, a === "data-testid" ? 1 : 2, findsOnly(el, selector));
    }
    const text = role && CLICKED_BY_TEXT.has(role) ? visibleText(el, 81) : "";
    const byRole = role && name && !echoes(name);
    const byText = text && text.length <= 80 && !echoes(text);
    if (byRole) add("role", "role=" + role + "[name=" + quote(name) + "]", 100, true);
    if (byText) add("text", "text=" + quote(text), 180, true);
    const id = attr(el, "id");
    if (id && !isGeneratedId(id) && !echoes(id)) add("id", "#" + cssIdent(id), 500, findsOnly(el, "#" + cssIdent(id)));
    const nm = attr(el, "name");
    if (nm && !echoes(nm)) add("name", el.localName + "[name=" + quote(nm) + "]", 520, findsOnly(el, el.localName + "[name=" + quote(nm) + "]"));
    const href = stableHref(el);
    if (href && !echoes(href)) add("href", el.localName + "[href=" + quote(href) + "]", 530, findsOnly(el, el.localName + "[href=" + quote(href) + "]"));
    candidates.push({ by: "css", selector: cssPath(el), score: 10000000 });
    return candidates.sort((a, b) => a.score - b.score).slice(0, 8).map(({ by, selector }) => ({ by, selector }));
  };
  const hintOf = (el) => {
    const tag = el.localName;
    const tid = attr(el, "data-testid"); if (tid) return cap("[data-testid=" + tid + "]", 120);
    if (el.id && !isGeneratedId(el.id)) return cap("#" + el.id, 120);
    const nm = attr(el, "name"); if (nm) return cap(tag + "[name=" + nm + "]", 120);
    return "";
  };
  let state = window[KEY];
  const fresh = !state;
  const push = (ev) => { if (state.events.length >= MAX_EVENTS) { state.dropped += 1; return; } state.events.push(ev); };
  const flush = () => {
    const p = state.pending; if (!p) return;
    state.pending = null;
    const el = p.el; const m = meta(el);
    const role = roleOf(el);
    const name = nameOf(el);
    const live = m.sensitive ? "" : cap(el.isContentEditable && el.tagName !== "INPUT" && el.tagName !== "TEXTAREA" ? el.textContent : el.value, 400);
    const ev = { t: "type", role, name, hint: m.sensitive ? "" : hintOf(el), inputType: m.inputType, selectors: selectorsOf(el, role, m.sensitive ? "" : name, live), meta: m, at: Date.now() };
    if (!m.sensitive) ev.value = live;
    push(ev);
  };
  if (!state) {
    state = { events: [], dropped: 0, pending: null, off: [], lastScrollY: window.scrollY || 0, scroll: 0 };
    const on = (type, fn) => { document.addEventListener(type, fn, true); state.off.push(() => document.removeEventListener(type, fn, true)); };
    on("input", (e) => { if (e.isTrusted && isText(e.target)) state.pending = { el: e.target }; });
    on("focusout", (e) => { if (e.isTrusted && state.pending && state.pending.el === e.target) flush(); });
    on("change", (e) => {
      if (!e.isTrusted) return; const el = e.target; if (!el || el.nodeType !== 1) return;
      if (isText(el)) { if (state.pending && state.pending.el === el) flush(); return; }
      flush(); const m = meta(el); const role = roleOf(el); const name = nameOf(el);
      if (el.tagName === "SELECT") {
        const opt = el.selectedOptions && el.selectedOptions[0];
        push({ t: "select", role, name, hint: m.sensitive ? "" : hintOf(el), inputType: m.inputType, selectors: selectorsOf(el, role, m.sensitive ? "" : name, ""), value: m.sensitive || !opt ? "" : cap(opt.textContent, 200), meta: m, at: Date.now() });
      } else if (el.tagName === "INPUT" && /^(checkbox|radio)$/i.test(el.type)) {
        push({ t: "check", role, name, hint: m.sensitive ? "" : hintOf(el), inputType: m.inputType, selectors: selectorsOf(el, role, m.sensitive ? "" : name, ""), checked: !!el.checked, meta: m, at: Date.now() });
      }
    });
    on("click", (e) => {
      if (!e.isTrusted) return;
      let el = e.target; if (!el || el.nodeType !== 1) return;
      const hit = el.closest ? el.closest("a,button,input,select,textarea,summary,label,[role=button],[role=link],[role=menuitem],[role=tab],[role=option]") : null;
      if (hit) el = hit;
      // A click on a label's text is a click on the control it names.
      if (el.tagName === "LABEL" && el.control) el = el.control;
      if (isText(el) || el.tagName === "SELECT" || (el.tagName === "INPUT" && /^(checkbox|radio)$/i.test(el.type))) return;
      flush(); const m = meta(el); const role = roleOf(el); const name = m.sensitive ? "" : nameOf(el);
      push({ t: "click", role, name, hint: m.sensitive ? "" : hintOf(el), inputType: m.inputType, selectors: selectorsOf(el, role, name, ""), meta: m, at: Date.now() });
    });
    on("keydown", (e) => {
      if (!e.isTrusted) return; const k = e.key;
      if (k !== "Enter" && k !== "Escape" && k !== "Tab") return;
      const el = e.target; const m = el && el.nodeType === 1 ? meta(el) : {};
      if (k === "Enter") flush();
      push({ t: "key", key: k, role: el && el.nodeType === 1 ? roleOf(el) : "", name: el && el.nodeType === 1 ? nameOf(el) : "", inputType: m.inputType, selectors: el && el.nodeType === 1 ? selectorsOf(el, roleOf(el), nameOf(el), "") : [], meta: m, at: Date.now() });
    });
    const onScroll = (e) => {
      if (!e.isTrusted) return;
      const y = window.scrollY || 0;
      state.scroll += y - state.lastScrollY;
      state.lastScrollY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    state.off.push(() => window.removeEventListener("scroll", onScroll));
    Object.defineProperty(window, KEY, { value: state, enumerable: false, configurable: true });
  }
  if (ACTION === "stop") flush();
  if (state.scroll !== 0) {
    const delta = Math.max(-20000, Math.min(20000, Math.trunc(state.scroll)));
    state.scroll = 0;
    if (delta !== 0) push({ t: "scroll", value: String(delta), at: Date.now() });
  }
  const events = state.events; state.events = [];
  const dropped = state.dropped; state.dropped = 0;
  const out = {
    fresh, href: cap(location.href, 2000), title: cap(document.title, 200), dropped, events,
    hasPassword: !!document.querySelector("input[type=password]"),
    hidden: document.visibilityState === "hidden",
  };
  if (ACTION === "stop") { state.off.forEach((f) => f()); delete window[KEY]; }
  return JSON.stringify(out);
}`;

export type CollectorAction = "poll" | "stop";

/** The function source for the broker `evaluate` command. The nonce keys the page-side state. */
export function collectorSource(nonce: string, action: CollectorAction): string {
  if (!/^[A-Za-z0-9]{8,64}$/.test(nonce)) throw new Error("SONG_LIVE_INVALID");
  return SCRIPT.replace("__KEY__", JSON.stringify(`__amble_rec_${nonce}`)).replace(
    "__ACTION__",
    JSON.stringify(action),
  );
}

const Text = (max: number) => z.string().max(max).optional();
const MetaSchema = z
  .object({
    inputType: Text(40),
    autocomplete: Text(80),
    fieldName: Text(120),
    fieldId: Text(120),
    placeholder: Text(160),
    label: Text(160),
    name: Text(160),
    sensitive: z.boolean().optional(),
  })
  .partial();
const SelectorSchema = z.object({
  by: z.enum(["testid", "role", "text", "id", "name", "href", "css"]),
  selector: z.string().min(1).max(400),
});
const RawEventSchema = z.object({
  t: z.enum(["click", "type", "select", "check", "key", "scroll", "wait"]),
  role: Text(80),
  name: Text(240),
  hint: Text(240),
  value: Text(1000),
  key: Text(20),
  checked: z.boolean().optional(),
  inputType: Text(40),
  selectors: z.array(SelectorSchema).max(12).optional(),
  at: z.number().int().nonnegative().optional(),
  meta: MetaSchema.optional(),
});
export const CollectorBatchSchema = z.object({
  fresh: z.boolean(),
  href: z.string().max(4000),
  title: z.string().max(400),
  dropped: z.number().int().min(0).max(100000),
  hasPassword: z.boolean(),
  hidden: z.boolean().optional(),
  events: z.array(z.unknown()).max(200),
});
export type CollectorBatch = Omit<z.infer<typeof CollectorBatchSchema>, "events"> & {
  events: RawEvent[];
};

/** Parses the evaluate result. Unreadable events are dropped one by one; an unreadable batch is null. */
export function parseCollectorBatch(resultJson: unknown): CollectorBatch | null {
  if (typeof resultJson !== "string" || resultJson.length > 400_000) return null;
  let inner: unknown;
  try {
    inner = JSON.parse(resultJson);
    // The evaluate command JSON-encodes the function's return value, which is itself a JSON string.
    if (typeof inner === "string") inner = JSON.parse(inner);
  } catch {
    return null;
  }
  const batch = CollectorBatchSchema.safeParse(inner);
  if (!batch.success) return null;
  const events: RawEvent[] = [];
  for (const raw of batch.data.events) {
    const event = RawEventSchema.safeParse(raw);
    if (event.success) events.push(event.data as RawEvent);
  }
  return { ...batch.data, events };
}
