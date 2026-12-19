// For each exported schema, writes a header line and then one line per sample input with what
// TypeScript's safeParse says about it. tests/differential.rs replays them through Rust.
//   node differential.mjs <output file>
import { closeSync, openSync, readdirSync, readFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { crateRoot, loadSchemas } from "./load.mjs";

const MAX_CASES = 120;
// Bytes of input kept per schema, so that huge unions cannot fill the disk.
const BUDGET = 120_000;
// Long enough for limit-sized strings, which are written once and not mutated.
const MAX_INPUT = 200_000;
const MAX_MUTATED = 4_000;
const MAX_STRING = 70_000;
// Values picked in turn for strings whose rules cannot be read off the schema.
const STRINGS = [
  "a",
  "abc",
  "value-1",
  "https://example.com/path",
  "  padded  ",
  "123",
  "a".repeat(32),
  "a".repeat(43),
  "a".repeat(64),
  "0".repeat(40),
  "2026-01-02T03:04:05.000Z",
  "550e8400-e29b-41d4-a716-446655440000",
  "user@example.com",
  "/home/user/project",
  "a/b",
  "Aa1_.-:",
  "",
];

/** A string matching a JavaScript regular expression, for the simple patterns zod schemas use. */
function fromRegex(source, variant) {
  let i = 0;
  const pick = (choices) => choices[variant % choices.length] ?? choices[0];
  const escape = (char) => {
    if (char === "d") return "5";
    if (char === "w") return "a";
    if (char === "s") return " ";
    if (char === "S" || char === "D" || char === "W") return char === "W" ? "-" : "a";
    if (char === "p") {
      i = source.indexOf("}", i) + 1;
      return "a";
    }
    if (char === "x" || char === "u") {
      const length = char === "u" ? 4 : 2;
      i += length;
      return String.fromCharCode(Number.parseInt(source.slice(i - length, i), 16));
    }
    return { n: "\n", r: "\r", t: "\t", b: "" }[char] ?? char;
  };
  const characterClass = () => {
    const negated = source[i] === "^";
    if (negated) i += 1;
    const members = [];
    const excluded = [];
    while (source[i] !== "]") {
      let char = source[i++];
      if (char === "\\") char = escape(source[i++]);
      if (source[i] === "-" && source[i + 1] !== "]") {
        const end = source[i + 1];
        i += 2;
        members.push(char, end);
        excluded.push([char, end]);
      } else {
        members.push(char);
        excluded.push([char, char]);
      }
    }
    i += 1;
    if (!negated) return pick(members);
    return [..."aZ5_-."].find((c) => !excluded.some(([lo, hi]) => c >= lo && c <= hi)) ?? "a";
  };
  const group = () => {
    const prefix = /^\?(?::|=|!|<=|<!|<[A-Za-z]+>)/.exec(source.slice(i))?.[0] ?? "";
    i += prefix.length;
    const text = sequence();
    i += 1;
    return { text, lookaround: /[=!]/.test(prefix) };
  };
  const atom = (char) => {
    if (char === "(") return group();
    let text = char;
    if (char === "[") text = characterClass();
    else if (char === "\\") text = escape(source[i++]);
    else if (char === ".") text = "a";
    return { text, lookaround: false };
  };
  const quantifier = () => {
    let range = [1, 1];
    const bounded = /^\{(\d+)(,(\d*))?\}/.exec(source.slice(i));
    if (bounded) {
      i += bounded[0].length;
      const min = Number(bounded[1]);
      const open = bounded[3] ? Number(bounded[3]) : min + 8;
      range = [min, bounded[2] ? open : min];
    } else if ("*+?".includes(source[i] || " ")) {
      range = { "*": [0, 4], "+": [1, 5], "?": [0, 1] }[source[i++]];
    }
    if (source[i] === "?") i += 1;
    return range;
  };
  const sequence = () => {
    const alternatives = [""];
    while (i < source.length && source[i] !== ")") {
      const char = source[i++];
      if (char === "|") alternatives.push("");
      if (char === "|" || char === "^" || char === "$") continue;
      const { text, lookaround } = atom(char);
      const [min, max] = quantifier();
      if (lookaround) continue;
      const count = Math.min(max, Math.max(min, [min, min + 1, max][variant % 3]));
      alternatives[alternatives.length - 1] += text.repeat(count);
    }
    return pick(alternatives);
  };
  return sequence();
}

const checksOf = (schema) => [
  ...(schema._zod.traits.has("$ZodCheck") ? [schema._zod.def] : []),
  ...(schema._zod.def.checks ?? []).map((c) => c._zod.def),
];

function sampleNumber(schema, { mode }) {
  const checks = checksOf(schema);
  const step = checks.some((c) => c.format === "safeint") ? 1 : 0.5;
  const limit = (name, direction) => {
    const found = checks.find((c) => c.check === name);
    return found && found.value + (found.inclusive ? 0 : direction * step);
  };
  const min = limit("greater_than", 1);
  const max = limit("less_than", -1);
  const edges = [
    () => Math.min(max ?? Infinity, Math.max(min ?? 0, 1)),
    () => (min === undefined ? -1 : min - step),
    () => max ?? Number.MAX_SAFE_INTEGER,
    () => (max ?? Number.MAX_SAFE_INTEGER) + (max === undefined ? 1 : step),
    () => 1.5,
  ];
  return edges[mode.edge]();
}

function sampleObject(schema, { mode, deep, next }) {
  const def = schema._zod.def;
  const out = {};
  for (const [key, field] of Object.entries(def.shape)) {
    const optional = field._zod.optin !== undefined;
    if (optional && (mode.minimal || deep)) continue;
    const value = next(field);
    if (value !== undefined) out[key] = value;
  }
  if (def.catchall && def.catchall._zod.def.type !== "never" && mode.variant % 2) {
    out.extraKey = next(def.catchall) ?? 1;
  }
  return out;
}

function arrayLength(schema, mode, deep) {
  const checks = checksOf(schema);
  const min =
    checks.find((c) => c.check === "min_length")?.minimum ??
    checks.find((c) => c.check === "length_equals")?.length ??
    0;
  const max = checks.find((c) => c.check === "max_length")?.maximum;
  if (mode.edge === 1) return Math.max(0, min - 1);
  if (mode.edge === 2 && max !== undefined && max <= 64) return max;
  if (mode.edge === 3 && max !== undefined && max <= 2000) return max + 1;
  if (mode.minimal || deep) return min;
  return Math.max(min, Math.min(max ?? 1, 1 + (mode.variant % 2)));
}

function sampleArray(schema, { mode, deep, next }) {
  const { element } = schema._zod.def;
  const length = Math.min(arrayLength(schema, mode, deep), 2001);
  if (length <= 3) return Array.from({ length }, () => next(element) ?? null);
  // A long list repeats one plain item.
  return Array.from({ length }).fill(sample(element, { ...mode, edge: 0 }, 7) ?? null);
}

function sampleRecord(schema, { mode, deep, next }) {
  const def = schema._zod.def;
  const out = {};
  if (deep) return out;
  const keys = def.keyType._zod.values;
  let names = mode.minimal ? [] : [next(def.keyType)];
  if (keys) names = [...keys].filter((_, i) => !def.partial || i % 2 === mode.variant % 2);
  for (const name of names) {
    const value = next(def.valueType);
    if (value !== undefined) out[name] = value;
  }
  return out;
}

const pickVariant = (values, mode) => values[mode.variant % values.length];
const inner = (schema, { next }) => next(schema._zod.def.innerType);
const defaulted = (schema, context) => (context.mode.minimal ? undefined : inner(schema, context));

const SAMPLERS = {
  string: (schema, { mode }) => sampleString(schema, mode),
  number: sampleNumber,
  boolean: (_, { mode }) => mode.variant % 2 === 0,
  null: () => null,
  undefined: () => undefined,
  never: () => undefined,
  literal: (schema, { mode }) => pickVariant(schema._zod.def.values, mode),
  enum: (schema, { mode }) => pickVariant([...schema._zod.values], mode),
  object: sampleObject,
  array: sampleArray,
  record: sampleRecord,
  // Deep in a tree, take the first member so recursion ends.
  union: (schema, { mode, deep, next }) =>
    next(deep ? schema._zod.def.options[0] : pickVariant(schema._zod.def.options, mode)),
  intersection: (schema, { next }) => ({
    ...next(schema._zod.def.left),
    ...next(schema._zod.def.right),
  }),
  optional: (schema, context) =>
    context.mode.minimal || context.deep ? undefined : inner(schema, context),
  nullable: (schema, context) =>
    context.deep || context.mode.variant % 4 === 3 ? null : inner(schema, context),
  default: defaulted,
  prefault: defaulted,
  catch: (schema, context) =>
    context.mode.edge === 1 ? { unexpected: true } : inner(schema, context),
  pipe: (schema, { next }) => {
    const def = schema._zod.def;
    return next(def.in._zod.def.type === "transform" ? def.out : def.in);
  },
  lazy: (schema, { depth, next }) => (depth > 9 ? null : next(schema._zod.innerType)),
  transform: (_, { mode }) => pickVariant(STRINGS, mode),
  custom: (_, { mode }) => ({ type: ["a", "text", "b"][mode.variant % 3] }),
};

/**
 * A sample for a schema. `mode` steers choices: which union member, whether optionals are
 * present, and whether lengths and numbers sit on or just past their limits.
 */
function sample(schema, requested, depth) {
  // Limits are probed near the top only; probing every level at once grows exponentially.
  const mode = depth > 2 && requested.edge ? { ...requested, edge: 0 } : requested;
  const next = (s) => sample(s, mode, depth + 1);
  const other = () =>
    mode.variant % 2 ? { key: "value" } : STRINGS[mode.variant % STRINGS.length];
  const sampler = SAMPLERS[schema._zod.def.type];
  return sampler ? sampler(schema, { mode, depth, deep: depth > 6, next }) : other();
}

const URLS = [
  "https://example.com/a",
  "http://localhost:8080",
  " wss://host/x ",
  "http:x",
  "no url",
];
const DATES = ["2026-01-02T03:04:05Z", "2024-02-29T23:59:59.123456Z", "2026-02-29T00:00:00Z"];
const FORMATS = {
  url: URLS,
  uuid: ["550e8400-e29b-41d4-a716-446655440000"],
  guid: ["550e8400-e29b-41d4-a716-446655440000"],
  datetime: DATES,
  email: ["user@example.com"],
  starts_with: ["https://example.com"],
};

function stringRules(schema) {
  const checks = checksOf(schema);
  const exact = checks.find((c) => c.check === "length_equals")?.length;
  const formats = checks.filter((c) => c.pattern || c.format);
  return {
    min: checks.find((c) => c.check === "min_length")?.minimum ?? exact ?? 0,
    max: checks.find((c) => c.check === "max_length")?.maximum ?? exact,
    pattern: formats.find((c) => c.pattern)?.pattern,
    format: formats[0]?.format,
  };
}

function plausibleString({ min, max, pattern, format }, mode) {
  if (Object.hasOwn(FORMATS, format)) return pickVariant(FORMATS[format], mode);
  if (pattern) {
    const value = fromRegex(pattern.source, mode.variant);
    return value.length < min ? fromRegex(pattern.source, 2) : value;
  }
  let value = pickVariant(STRINGS, mode);
  if (value.length < min) value = "a".repeat(Math.min(min, MAX_STRING));
  return max !== undefined && value.length > max ? value.slice(0, max) : value;
}

function sampleString(schema, mode) {
  const rules = stringRules(schema);
  const { min, max, pattern, format } = rules;
  // Limits are measured with characters outside the BMP, where UTF-16 and code points differ.
  const fill = (length) => (pattern || format ? "a" : "😀").repeat(Math.max(0, length));
  const bounded = max !== undefined && max <= MAX_STRING;
  if (mode.edge === 1 && min > 0) return fill(min - 1);
  if (mode.edge === 2 && bounded) return fill(max);
  if (mode.edge === 3 && bounded) return fill(max + 1);
  const value = plausibleString(rules, mode);
  return mode.edge === 4 ? `\uFEFF\u00A0${value}\u2028\u0085` : value;
}

/** A structural edit at one spot; false when the choice does not apply there. */
function edit({ node, parent, key }, choice, random, root) {
  if (choice === 0 && !Array.isArray(parent) && parent !== root) {
    delete parent[key];
    return true;
  }
  if (choice === 1 && node && typeof node === "object" && !Array.isArray(node)) {
    node[["unknownKey", "__proto__x", "type"][random(3)]] = "x";
    return true;
  }
  if (choice === 2 && typeof node === "string") {
    const texts = [` ${node} `, node.toUpperCase(), `${node}\n`, `${node}!`, node.repeat(3)];
    parent[key] = texts[random(5)];
    return true;
  }
  return false;
}

/** Changes one place in a value, to probe type, key and strictness rules. */
function mutate(value, random) {
  const spots = [];
  const collect = (node, parent, key) => {
    spots.push({ node, parent, key });
    if (node && typeof node === "object") {
      for (const k of Object.keys(node)) collect(node[k], node, k);
    }
  };
  const root = { value: structuredClone(value) };
  collect(root.value, root, "value");
  const spot = spots[random(spots.length)];
  if (!edit(spot, random(5), random, root)) {
    const wrong = [null, 0, -1, 1.5, "", "x", " x ", "X", [], {}, true, false, 2 ** 53];
    spot.parent[spot.key] = wrong[random(wrong.length)];
  }
  return root.value;
}

function cases(schema, seed) {
  // A small seeded generator keeps runs identical.
  let state = seed + 1;
  const random = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) % n;
  };
  const def = schema._zod.def;
  const members = def.type === "union" ? def.options.length : 0;
  const variants = Math.min(Math.max(members, 8), 48);
  const inputs = new Set();
  let bytes = 0;
  let oversized = 0;
  const add = (value) => {
    const text = value === undefined ? undefined : JSON.stringify(value);
    if (text === undefined || inputs.has(text) || text.length > MAX_INPUT) return;
    // A few large limit cases always fit; after that the budget applies.
    if (text.length > MAX_MUTATED && oversized++ >= 6) return;
    if (text.length <= MAX_MUTATED && bytes > BUDGET) return;
    if (text.length <= MAX_MUTATED) bytes += text.length;
    inputs.add(text);
  };
  for (let variant = 0; variant < variants; variant += 1) {
    add(sample(schema, { variant, edge: 0, minimal: false }, 0));
    if (variant < 4) add(sample(schema, { variant, edge: 0, minimal: true }, 0));
  }
  for (let edge = 1; edge <= 4; edge += 1) {
    for (let variant = 0; variant < 3; variant += 1) {
      add(sample(schema, { variant, edge, minimal: false }, 0));
    }
  }
  const bases = [...inputs].filter((text) => text.length <= MAX_MUTATED);
  for (const extra of [null, 0, "", "x", [], {}, true]) add(extra);
  for (let i = 0; inputs.size < MAX_CASES && i < 140 && bases.length; i += 1) {
    add(mutate(JSON.parse(bases[i % bases.length]), random));
  }
  return [...inputs].slice(0, MAX_CASES);
}

/** Hand-picked inputs from samples/*.json, for rules random samples do not reach. */
function extraSamples() {
  const extra = new Map();
  const dir = join(crateRoot, "samples");
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(".json")) continue;
    for (const [root, inputs] of Object.entries(JSON.parse(readFileSync(join(dir, name))))) {
      extra.set(root, [...(extra.get(root) ?? []), ...inputs.map((i) => JSON.stringify(i))]);
    }
  }
  return extra;
}

function verdict(schema, input) {
  try {
    const result = schema.safeParse(JSON.parse(input));
    if (result.success) return `true,${JSON.stringify(result.data) ?? "null"}`;
  } catch {
    // A rule that throws is a rejection as far as a caller is concerned.
  }
  return "false,null";
}

function writeSchema(file, root, schema, seed, extra) {
  let samplerError;
  let inputs = [];
  try {
    inputs = cases(schema, seed);
  } catch (error) {
    samplerError = String(error);
  }
  writeSync(file, `${JSON.stringify({ root, samplerError })}\n`);
  for (const input of [...inputs, ...extra]) {
    writeSync(file, `[${input},${verdict(schema, input)}]\n`);
  }
}

const { modules } = await loadSchemas();
const extra = extraSamples();
const file = openSync(process.argv[2], "w");
let index = 0;
for (const module of modules) {
  for (const { name, schema } of module.exports) {
    const root = `${module.id}::${name}`;
    writeSchema(file, root, schema, index, extra.get(root) ?? []);
    extra.delete(root);
    index += 1;
  }
}
closeSync(file);
if (extra.size) throw new Error(`samples/ names unknown schemas: ${[...extra.keys()]}`);
