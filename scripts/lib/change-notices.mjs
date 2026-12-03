// Apache-2.0 section 4(b) change notices: which files can carry one, how it is written, and the two
// records the repository keeps (app/MODIFICATIONS.md and app/UNMODIFIED-FILES.sha256).
import { createHash } from "node:crypto";

export const NOTICE_TEXT = "Modified by Amble Contributors. See app/MODIFICATIONS.md.";
export const MODIFICATIONS = "app/MODIFICATIONS.md";
export const UNMODIFIED = "app/UNMODIFIED-FILES.sha256";

// Files whose bytes are pinned or consumed as data. They are listed instead of stamped.
export const NEVER_STAMP = [/\.patch$/, /(^|\/)patches\//, /(^|\/)fixtures?\//, /(^|\/)vendor\//];

const SLASH = /\.(ts|tsx|js|jsx|mjs|cjs|kt|kts|java|swift|c|h|cc|cpp|hpp|m|mm|gradle)$/;
const HASH = /(\.(sh|bash|yml|yaml|toml|py|rb|nix|ps1|example)|(^|\/)(\.gitignore|\.dockerignore|Dockerfile|Makefile|Podfile|Fastfile|Appfile|Gemfile))$/;
const ANGLE = /\.(md|mdx|html|htm|xml|svg|plist|entitlements)$/;
const BLOCK = /\.(css|scss)$/;

/** The notice as a comment line for this path, or null when the file cannot carry one. */
export function noticeLine(path) {
  if (NEVER_STAMP.some((re) => re.test(path))) return null;
  if (SLASH.test(path)) return `// ${NOTICE_TEXT}`;
  if (HASH.test(path)) return `# ${NOTICE_TEXT}`;
  if (ANGLE.test(path)) return `<!-- ${NOTICE_TEXT} -->`;
  if (BLOCK.test(path)) return `/* ${NOTICE_TEXT} */`;
  return null;
}

/** Inserts the notice after any shebang, XML declaration, doctype or front matter. */
export function addNotice(path, text) {
  const line = noticeLine(path);
  if (!line || text.includes(NOTICE_TEXT)) return text;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const bom = text.charCodeAt(0) === 0xfeff ? "﻿" : "";
  let rest = text.slice(bom.length);
  let head = "";
  const take = (re) => {
    const match = re.exec(rest);
    if (!match) return false;
    head += match[0];
    rest = rest.slice(match[0].length);
    return true;
  };
  take(/^#![^\n]*\n/);
  if (/\.(md|mdx)$/.test(path)) take(/^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n/);
  if (ANGLE.test(path)) {
    take(/^<\?xml[^>]*\?>[ \t]*\r?\n?/);
    take(/^<!DOCTYPE[^>]*>[ \t]*\r?\n?/i);
  }
  if (head && !head.endsWith("\n")) head += eol;
  // In Markdown a comment line directly above a heading or paragraph joins that block; the blank
  // line keeps the notice its own block, which is also how the formatter writes it.
  const gap = /\.(md|mdx)$/.test(path) && rest && !/^\r?\n/.test(rest) ? eol : "";
  return `${bom}${head}${line}${eol}${gap}${rest}`;
}

const isBinary = (buf) => buf.subarray(0, 8000).includes(0);

/** Content hash that does not change with the checkout's line endings. */
export function contentHash(buf) {
  const data = isBinary(buf) ? buf : Buffer.from(buf.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
  return createHash("sha256").update(data).digest("hex");
}

const HEADER = `# Modified files

Parts of \`app/\` come from software licensed under the Apache License 2.0 (see \`app/LICENSE\`).
The files below were changed by Amble Contributors. Files that can carry a comment also say so at
the top. Some files of the original software are not included here.

Paths are relative to \`app/\`. Keep this list current with
\`node scripts/check-change-notices.mjs --write\`.
`;

/** entries: Map of repository path -> previous repository path, or null when the path did not move. */
export function renderModifications(entries) {
  const short = (p) => p.replace(/^app\//, "");
  const sorted = [...entries].sort(([a], [b]) => (a < b ? -1 : 1));
  const changed = sorted.filter(([, from]) => !from).map(([p]) => `- \`${short(p)}\``);
  const moved = sorted
    .filter(([, from]) => from)
    .map(([p, from]) => `- \`${short(p)}\` (from \`${short(from)}\`)`);
  return `${HEADER}\n## Changed\n\n${changed.join("\n")}\n\n## Moved or extracted, and changed\n\n${moved.join("\n")}\n`;
}

export function parseModifications(text) {
  const entries = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = /^- `([^`]+)`(?: \(from `([^`]+)`\))?$/.exec(line);
    if (match) entries.set(`app/${match[1]}`, match[2] ? `app/${match[2]}` : null);
  }
  return entries;
}

export const renderUnmodified = (hashes) =>
  [...hashes]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([path, hash]) => `${hash}  ${path}`)
    .join("\n") + "\n";

export function parseUnmodified(text) {
  const hashes = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (match) hashes.set(match[2], match[1]);
  }
  return hashes;
}
