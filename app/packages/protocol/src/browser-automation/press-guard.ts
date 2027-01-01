// The page probe for the agent's browser presses. Adapted from hermes-conduit-desktop
// (src/main/sharedBrowserGuard.ts PRESS_PROBE and src/main/sharedBrowserHands.ts SECRET_KIND),
// commit cc86cae54b124c5a0247ee65d67c8853e690e04e, Copyright (c) 2026 Eric, MIT.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt.
// Changed: TypeScript schemas, drag, select and shortcut-key probes, focus lookup through shadow
// roots and frames, and an explicit "unknown" answer that the daemon treats as a press to ask about.
import { z } from "zod";

/**
 * What the daemon is about to do, so the browser host can say what it would land on. `ref` is left
 * out for a key that goes wherever the keys already are, and for `page`, which only asks where the
 * tab is.
 */
export const BrowserAutomationPressInputSchema = z.object({
  /** `type`: text is about to go into a field. The text itself is never sent to the probe. */
  kind: z.enum(["click", "key", "drop", "select", "page", "type"]),
  ref: z.string().min(1).optional(),
  /** For `key`: the key as the agent named it, for example "Enter" or "Control+Enter". */
  key: z.string().max(64).optional(),
  /** For `select`: the option value about to be chosen. */
  value: z.string().max(4096).optional(),
});
export type BrowserAutomationPressInput = z.infer<typeof BrowserAutomationPressInputSchema>;

export const BrowserAutomationPressProbeSchema = z.object({
  /** How the press arrives. */
  mode: z.enum(["click", "key"]),
  /** The control pressed, in its own words; for a field's Enter, its form's button. */
  label: z.string().max(200),
  control: z.enum(["button", "link", "field", "other"]),
  /** The press sends a form in. */
  submits: z.boolean(),
  /** What goes in with it was written to be read: a message, a comment, a post. */
  writes: z.boolean(),
  /** The page takes a payment: a card's fields, a payment frame, a checkout's address. */
  pays: z.boolean(),
  site: z.string().max(253),
  url: z.string().max(2048),
  title: z.string().max(200),
  /** For `type`: the field written into takes a password, a verification code or card details. */
  secret: z.enum(["password", "code", "card"]).optional(),
  /** For `page`: which secret fields the page holds. Left out when it could not look everywhere. */
  secrets: z.array(z.enum(["password", "code", "card"])).optional(),
  /** A key pressed outside any field, which a page may treat as a command. */
  shortcut: z.enum(["delete", "key"]).optional(),
});
export type BrowserAutomationPressProbe = z.infer<typeof BrowserAutomationPressProbeSchema>;

export const BrowserAutomationProbePressResultFields = {
  /** `nothing`: this input presses nothing. `unknown`: the page could not say. */
  outcome: z.enum(["press", "nothing", "unknown"]),
  press: BrowserAutomationPressProbeSchema.optional(),
};

/**
 * The hosts whose frame on a page is a payment form's (a card number typed in someone else's frame),
 * as a regular expression literal for page script.
 */
const PAYMENT_FRAME =
  "/(^|\\.)(stripe\\.com|paypal\\.com|braintreegateway\\.com|adyen\\.com|checkout\\.com|squareup\\.com|squarecdn\\.com|klarna\\.com|pay\\.google\\.com|shopifycs\\.com|affirm\\.com|afterpay\\.com|mollie\\.com|razorpay\\.com)$/i";

/**
 * Letters of the scripts written with no spaces between words (Chinese, Japanese with its half-width
 * kana, Thai, Lao, Burmese, Khmer), as a character class for page script.
 */
const UNSPACED =
  "[\\u3040-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uff66-\\uff9f\\ud840-\\ud8bf\\u0e00-\\u0eff\\u1000-\\u109f\\u1780-\\u17ff]";

const SECRET_KIND = `function (el) {
  if (!el || el.tagName !== 'INPUT') { return ''; }
  var type = (el.getAttribute('type') || '').toLowerCase();
  if (type === 'password') { return 'password'; }
  var auto = ' ' + (el.getAttribute('autocomplete') || '').toLowerCase() + ' ';
  if (/ (current-password|new-password|one-time-code) /.test(auto)) { return 'password'; }
  if (/ cc-(number|csc|exp|exp-month|exp-year) /.test(auto)) { return 'card'; }
  var hint = ((el.getAttribute('name') || '') + ' ' + (el.id || '')).toLowerCase();
  if (/card.?(number|num|no)\\b|cardnumber|\\bcc.?(number|num)\\b|\\bcvc\\b|\\bcvv\\b|\\bcsc\\b|security.?code/.test(hint)) { return 'card'; }
  return '';
}`;

const FIELD_SECRET = `function (el) {
  if (!el || el.tagName !== 'INPUT') { return ''; }
  var auto = ' ' + (el.getAttribute('autocomplete') || '').toLowerCase() + ' ';
  if ((el.getAttribute('type') || '').toLowerCase() === 'password' || / (current-password|new-password) /.test(auto)) { return 'password'; }
  if (auto.indexOf(' one-time-code ') >= 0) { return 'code'; }
  var hint = [el.getAttribute('name'), el.id, el.getAttribute('aria-label'), el.getAttribute('placeholder')].join(' ').toLowerCase();
  if (/passw(or)?d|\\bpwd\\b/.test(hint)) { return 'password'; }
  if (/\\botp\\b|one.?time|verification.?code|auth(entication)?.?code|sms.?code|totp|\\b2fa\\b|\\bmfa\\b/.test(hint)) { return 'code'; }
  return '';
}`;

/**
 * `function (el, input)`, read in the page before the input goes in. `el` is the element aimed at,
 * or null for where the keys are. Answers `{ outcome, press? }`.
 */
const PRESS_PROBE = `function (el, input) {
  var secretKind = ${SECRET_KIND};
  var fieldSecret = ${FIELD_SECRET};
  var PAYMENT_FRAME = ${PAYMENT_FRAME};
  var UNKNOWN = { outcome: 'unknown' };
  var NOTHING = { outcome: 'nothing' };
  var key = '';
  if (input.kind === 'key') {
    var parts = String(input.key || 'Enter').split('+');
    var name = parts.pop() || '+';
    var held = parts.join(' ').toLowerCase();
    if (name === 'Enter' || name === 'NumpadEnter' || name === 'Return') {
      // Shift+Enter is a new line where words are written; Control or Command with Enter sends.
      if (/shift/.test(held) && !/control|meta|mod/.test(held)) { return NOTHING; }
      key = 'Enter';
    } else if (name === 'Space' || name === ' ') { key = 'Space'; }
    else if (name === 'Delete' || name === 'Backspace') { key = 'Delete'; }
    else if (name.length === 1) { key = 'Shortcut'; }
    else { return NOTHING; }
  }
  if (!el && input.kind !== 'page') {
    el = document.activeElement;
    while (el) {
      if (el.shadowRoot && el.shadowRoot.activeElement) { el = el.shadowRoot.activeElement; continue; }
      if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
        var inner = null;
        try { inner = el.contentDocument; } catch (err) { inner = null; }
        if (!inner) { return UNKNOWN; }
        el = inner.activeElement;
        continue;
      }
      break;
    }
    if (!el) { el = document.body; }
  }
  var doc = (el && el.ownerDocument) || document;
  var view = doc.defaultView || window;
  var cut = function (text, max) { return String(text || '').replace(/\\s+/g, ' ').trim().slice(0, max); };
  var out = { mode: key ? 'key' : 'click', label: '', control: 'other', submits: false, writes: false, pays: false,
    site: cut(view.location.hostname.replace(/^www\\./, ''), 253), url: String(view.location.href).slice(0, 2048), title: cut(doc.title, 120) };
  out.pays = (function () {
    if (/(^|[\\/_.-])(checkout|payments?|pay|billing|purchase|place-?order|order-?(review|confirm|confirmation|summary))([\\/_.-]|$)/i.test(view.location.pathname)) { return true; }
    var inputs = doc.querySelectorAll('input');
    for (var i = 0; i < inputs.length && i < 400; i++) { if (secretKind(inputs[i]) === 'card') { return true; } }
    var frames = doc.querySelectorAll('iframe[src]');
    for (var j = 0; j < frames.length && j < 60; j++) {
      var host = '';
      try { host = new URL(frames[j].src, view.location.href).hostname; } catch (err) { continue; }
      if (!PAYMENT_FRAME.test(host)) { continue; }
      // A payment form's frame has a size; the ones a site loads on every page to watch for fraud have none.
      var rect = frames[j].getBoundingClientRect();
      if (rect.width >= 60 && rect.height >= 20) { return true; }
    }
    return false;
  })();
  var done = function () { return { outcome: 'press', press: out }; };
  if (input.kind === 'page') {
    // What a script on this page could read or fill: its fields, open shadow roots and own frames.
    var found = {};
    var roots = [document];
    var looked = 0;
    while (roots.length && looked <= 20000) {
      var nodes = roots.pop().querySelectorAll('*');
      for (var n = 0; n < nodes.length && looked <= 20000; n++, looked++) {
        var node = nodes[n];
        var holds = secretKind(node) === 'card' ? 'card' : fieldSecret(node);
        if (holds) { found[holds] = true; }
        if (node.shadowRoot) { roots.push(node.shadowRoot); }
        if (node.tagName === 'IFRAME' || node.tagName === 'FRAME') {
          try { if (node.contentDocument) { roots.push(node.contentDocument); } } catch (err) { /* another origin: a script cannot read it either */ }
        }
      }
    }
    if (looked <= 20000) { out.secrets = Object.keys(found); }
    return done();
  }
  if (!el || !el.tagName) { return UNKNOWN; }
  if (input.kind === 'type') {
    var secret = secretKind(el) === 'card' ? 'card' : fieldSecret(el);
    if (secret) { out.secret = secret; }
    return done();
  }
  // A click lands on what is drawn at the element's middle, which may be a control inside it.
  if ((input.kind === 'click' || input.kind === 'drop') && el.getBoundingClientRect) {
    if (el.scrollIntoView) { el.scrollIntoView({ block: 'center', inline: 'center' }); }
    var box = el.getBoundingClientRect();
    var root = el.getRootNode ? el.getRootNode() : doc;
    var hit = root.elementFromPoint ? root.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) : null;
    if (hit && el.contains(hit)) { el = hit; }
  }
  if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') { return UNKNOWN; }
  var words = function (node) {
    if (!node || node === doc.body || node === doc.documentElement) { return ''; }
    var said = node.getAttribute && (node.getAttribute('aria-label') || '');
    if (!said && node.tagName === 'INPUT') { said = node.value || node.getAttribute('alt') || node.getAttribute('title') || ''; }
    if (!said) { said = node.innerText || node.textContent || ''; }
    if (!said && node.querySelector) {
      var pic = node.querySelector('img[alt], svg[aria-label], [title]');
      said = pic ? (pic.getAttribute('alt') || pic.getAttribute('aria-label') || pic.getAttribute('title') || '') : '';
    }
    if (!said && node.getAttribute) { said = node.getAttribute('title') || ''; }
    return cut(said, 80);
  };
  if (input.kind === 'select') {
    var options = el.options || [];
    var chosen = '';
    for (var o = 0; o < options.length; o++) {
      if (options[o].value === input.value || cut(options[o].label, 4096) === input.value) { chosen = options[o].label || options[o].value; break; }
    }
    out.label = cut(chosen || input.value, 80);
    return done();
  }
  var BUTTONS = 'button, input[type="submit"], input[type="button"], input[type="image"], input[type="reset"], [role="button"], [role="menuitem"], [role="option"], [role="tab"], summary';
  var LINKS = 'a[href], [role="link"]';
  var pressed = el.closest ? (el.closest(BUTTONS) || el.closest(LINKS)) : null;
  var isField = function (node) {
    if (!node || !node.tagName) { return false; }
    if (node.isContentEditable === true) { return true; }
    if (node.tagName === 'TEXTAREA' || node.tagName === 'SELECT') { return true; }
    return node.tagName === 'INPUT' && !/^(submit|button|image|reset|checkbox|radio)$/i.test(node.getAttribute('type') || '');
  };
  // A key typed into a field is text.
  if (key === 'Delete' || key === 'Shortcut') {
    if (isField(el)) { return NOTHING; }
    out.shortcut = key === 'Delete' ? 'delete' : 'key';
    out.label = words(el);
    return done();
  }
  var written = function (node) {
    if (!node) { return false; }
    if (node.tagName === 'TEXTAREA') { return /\\S/.test(node.value || ''); }
    return node.isContentEditable === true && /\\S/.test(node.innerText || node.textContent || '');
  };
  var formOf = function (node) { return node ? (node.form || (node.closest ? node.closest('form') : null)) : null; };
  var several = function (text) {
    text = String(text || '');
    if (/\\S\\s+\\S/.test(text)) { return true; }
    var unspaced = text.match(/${UNSPACED}/g);
    return !!unspaced && unspaced.length >= 4;
  };
  // A one-line box that takes words written to be read: not a search, a name, an address, a code or a sign-in.
  var prose = function (node) {
    if (!node || node.tagName !== 'INPUT' || !/^(text)?$/i.test(node.getAttribute('type') || '')) { return false; }
    if (secretKind(node)) { return false; }
    var auto = (node.getAttribute('autocomplete') || '').toLowerCase();
    if (auto && auto !== 'on' && auto !== 'off') { return false; }
    var role = (node.getAttribute('role') || '').toLowerCase();
    if (role === 'searchbox' || role === 'combobox' || node.getAttribute('list') || node.getAttribute('aria-autocomplete')) { return false; }
    var named = [node.getAttribute('name'), node.id, node.getAttribute('placeholder'), node.getAttribute('aria-label')].join(' ');
    if (/(^|[^a-z])(q|query|search|find|filter|keywords?|lookup|suche|suchen|buscar|busca|chercher|recherche|cari|cerca|szukaj|ara)([^a-z]|$)|поиск|найти|検索|검색|搜索|搜尋/i.test(named)) { return false; }
    var form = formOf(node);
    if (form) {
      if ((form.getAttribute('role') || '').toLowerCase() === 'search') { return false; }
      if ((form.getAttribute('method') || '').toLowerCase() === 'get') { return false; }
      if (form.querySelector('input[type="password"]')) { return false; }
    }
    return true;
  };
  var formWrites = function (form) {
    if (!form) { return false; }
    var parts = form.querySelectorAll('textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]');
    for (var i = 0; i < parts.length; i++) { if (written(parts[i])) { return true; } }
    var lines = form.querySelectorAll('input');
    for (var j = 0; j < lines.length && j < 200; j++) { if (several(lines[j].value) && prose(lines[j])) { return true; } }
    return false;
  };
  if (pressed) {
    var isLink = !pressed.matches(BUTTONS);
    out.control = isLink ? 'link' : 'button';
    out.label = words(pressed);
    if (!isLink && !/^(button|reset)$/i.test(pressed.getAttribute('type') || '') && (pressed.tagName === 'BUTTON' || pressed.tagName === 'INPUT')) {
      var own = formOf(pressed);
      out.submits = !!own;
      out.writes = formWrites(own);
    }
    return done();
  }
  if (isField(el)) {
    out.control = 'field';
    // A click in a field puts the keys there, and Space in one is a space.
    if (key !== 'Enter') { return key ? NOTHING : done(); }
    var texty = el.tagName === 'TEXTAREA' || el.isContentEditable === true;
    var form = formOf(el);
    var submit = form ? form.querySelector('button:not([type]), button[type="submit"], input[type="submit"], input[type="image"]') : null;
    out.submits = !!form || !texty;
    out.label = words(submit);
    out.writes = texty ? written(el) : several(el.value) ? prose(el) || formWrites(form) : formWrites(form);
    return done();
  }
  if (key === 'Space' && !(el.getAttribute && el.getAttribute('tabindex') !== null) && !/^(checkbox|radio)$/i.test(el.getAttribute('type') || '')) { return NOTHING; }
  out.label = words(el);
  // A checkbox or radio is named by its label.
  if (!out.label && el.labels && el.labels[0]) { out.label = words(el.labels[0]); }
  return done();
}`;

const JS_CODE_STRING_ESCAPES: Readonly<Record<string, string>> = {
  "<": "\\u003C",
  ">": "\\u003E",
  "/": "\\u002F",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

function serializePressProbeInput(input: BrowserAutomationPressInput): string {
  return JSON.stringify(input).replace(
    /[<>/\u2028\u2029]/g,
    (character) => JS_CODE_STRING_ESCAPES[character] ?? character,
  );
}

/** One page expression that probes `elementExpression` (an element, or "null") for `input`. */
export function buildPressProbeExpression(
  elementExpression: string,
  input: BrowserAutomationPressInput,
): string {
  return `(${PRESS_PROBE})(${elementExpression}, ${serializePressProbeInput(input)})`;
}

export interface PressProbeAnswer {
  outcome: "press" | "nothing" | "unknown";
  press?: BrowserAutomationPressProbe;
}

/** Reads what the page answered. Anything that is not a well formed answer is `unknown`. */
export function readPressProbeAnswer(raw: unknown): PressProbeAnswer {
  const parsed = z.object(BrowserAutomationProbePressResultFields).safeParse(raw);
  if (!parsed.success) return { outcome: "unknown" };
  if (parsed.data.outcome === "press" && !parsed.data.press) return { outcome: "unknown" };
  return parsed.data;
}
