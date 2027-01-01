// Rewrites earlier label keys to their Amble spelling. Used on code that arrives from Paseo, so an
// upstream intake cannot bring `paseo.*` labels back. The list is protocol/src/amble-labels.ts.
//
//   node scripts/amble-label-names.mjs [--check] <file>...
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("../packages/protocol/src/amble-labels.ts", import.meta.url));
const QUOTE = "([\"'`])";
/** Files whose job is to name the earlier spellings. */
export const NAMES_BOTH =
  /(amble-labels|amble-wire|lyre-wire|bots-compat|wire-compat|agent-protections\/gate\.ts|reserved-agent-labels|\/fixtures\/|\/generated\/)/;

function list(source, name) {
  const body = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(source)?.[1];
  if (body === undefined) throw new Error(`amble-labels.ts no longer declares ${name}`);
  return [...body.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Only whole quoted keys and key families, so message types that share a prefix are left alone. */
export function withAmbleLabelNames(text) {
  const source = readFileSync(SOURCE, "utf8");
  let result = text;
  for (const [prefix, names, families] of [
    ["paseo", list(source, "UPSTREAM_LABELS"), list(source, "UPSTREAM_LABEL_FAMILIES")],
    ["lyre", list(source, "OWN_LABELS"), list(source, "OWN_LABEL_FAMILIES")],
  ]) {
    for (const name of names) {
      const quoted = new RegExp(`${QUOTE}${prefix}\\.${escape(name)}\\1`, "g");
      result = result.replace(quoted, `$1amble.${name}$1`);
    }
    for (const family of families) {
      const opening = new RegExp(`${QUOTE}${prefix}\\.${escape(family)}`, "g");
      result = result.replace(opening, `$1amble.${family}`);
    }
  }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const changed = process.argv.slice(2).filter((file) => {
    if (file === "--check" || NAMES_BOTH.test(file.replaceAll("\\", "/"))) return false;
    const before = readFileSync(file, "utf8");
    const after = withAmbleLabelNames(before);
    if (after !== before && !check) writeFileSync(file, after);
    return after !== before;
  });
  if (changed.length) process.stdout.write(`${changed.join("\n")}\n`);
  if (check && changed.length) process.exit(1);
}
