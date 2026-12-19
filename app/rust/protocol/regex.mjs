// Translates a JavaScript regular expression into the dialect of Rust's fancy-regex, keeping
// JavaScript's meaning of \d, \w, \s, \b and "." and its class syntax.

// ECMAScript WhiteSpace and LineTerminator.
const SPACE =
  "\\t\\n\\x0B\\x0C\\r \\xA0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF";
const CLASSES = { d: "0-9", w: "A-Za-z0-9_", s: SPACE };

const fail = (what, source) => {
  throw new Error(`Unsupported ${what} in /${source}/`);
};

const WORD_BOUNDARY = "(?:(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?=[A-Za-z0-9_]))";

/** \d, \w, \s and their negations. */
function classEscape(next, inClass) {
  const members = CLASSES[next.toLowerCase()];
  const negated = next !== next.toLowerCase();
  return inClass && !negated ? members : `[${negated ? "^" : ""}${members}]`;
}

/** Translates the escape whose letter is at `i`; returns the text and the last index used. */
function escape(source, i, inClass) {
  const next = source[i];
  if (CLASSES[next.toLowerCase()]) return [classEscape(next, inClass), i];
  if (next === "b" && !inClass) return [WORD_BOUNDARY, i];
  if (next === "p" || next === "P") {
    const end = source.indexOf("}", i);
    return [`\\${source.slice(i, end + 1)}`, end];
  }
  if (next === "u" || next === "x") {
    const length = next === "u" ? 4 : 2;
    const hex = source.slice(i + 1, i + 1 + length);
    if (!/^[0-9a-fA-F]+$/.test(hex)) fail("escape", source);
    return [`\\x{${hex}}`, i + length];
  }
  if ("nrtf".includes(next)) return [`\\${next}`, i];
  if (next === "v") return ["\\x0B", i];
  if (next === "0") return ["\\x00", i];
  if (/[A-Za-z0-9]/.test(next)) fail(`escape \\${next}`, source);
  // fancy-regex treats \< and \> as word boundaries.
  return [next === "<" || next === ">" ? next : `\\${next}`, i];
}

/** Translates the class member at `i`; returns the text and the last index used. */
function classMember(source, i, insensitive) {
  const char = source[i];
  if (char === "[" || char === "&" || char === "~") return [`\\${char}`, i];
  if (char === "-" && source[i - 1] === "-") return ["\\-", i];
  if (!insensitive || !/[A-Za-z]/.test(char)) return [char, i];
  if (source[i + 1] === "-" && /[A-Za-z]/.test(source[i + 2])) {
    const range = `${char}-${source[i + 2]}`;
    return [range.toLowerCase() + range.toUpperCase(), i + 2];
  }
  return [char.toLowerCase() + char.toUpperCase(), i];
}

/** A character outside any class. `before` is the translation so far. */
function plain(char, insensitive, before) {
  if (char === ".") return "[^\\n\\r\\u2028\\u2029]";
  const cased = insensitive && /[A-Za-z]/.test(char) && !/\(\?<?$/.test(before);
  return cased ? `[${char.toLowerCase()}${char.toUpperCase()}]` : char;
}

export function translateRegex(source, flags) {
  if (/[^iu]/.test(flags)) throw new Error(`Unsupported regex flags "${flags}" on /${source}/`);
  const insensitive = flags.includes("i");
  let out = "";
  let inClass = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    let text = char;
    if (char === "\\") {
      [text, i] = escape(source, i + 1, inClass);
    } else if (inClass) {
      if (char === "]") inClass = false;
      else [text, i] = classMember(source, i, insensitive);
    } else if (char === "[") {
      inClass = true;
      if (source[i + 1] === "^") {
        text = "[^";
        i += 1;
      }
      if (source[i + 1] === "]") fail("empty class", source);
    } else {
      text = plain(char, insensitive, out);
    }
    out += text;
  }
  if (inClass) fail("unterminated class", source);
  return out;
}
