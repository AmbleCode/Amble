// Carries legal/third-party-notices.txt into the notices the apps ship and show in
// Settings, and refreshes the checksums and text modules that go with them. Needs
// Node.js only:
//
//   node app/scripts/sync-legal-notices.mjs           write
//   node app/scripts/sync-legal-notices.mjs --check   fail when something is out of date
//
// It updates the hand-written section of the in-app document. The other sections,
// taken from legal/licenses/, are left as they are.
import { createHash } from "node:crypto";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);
const SOURCE = "legal/third-party-notices.txt";
const ASSETS = "app/packages/app/assets/legal/";
const FEATURE = "app/packages/app/src/features/account-billing/legal/";
const DOCUMENT = "third-party-notices.txt";
const START = "\n\nAcknowledgments and scope\n\n";
const END = "\n\n---\n\nPaseo — application source, Apache-2.0\n\n";

const check = process.argv.includes("--check");
const read = (path) => fs.readFileSync(new URL(path, root), "utf8");
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const measure = (text) => ({ sha256: sha256(text), bytes: Buffer.byteLength(text) });

// Prettier's choice of quotes, so the generated module stays formatted.
function quoted(value) {
  const json = JSON.stringify(value);
  const doubles = value.split('"').length - 1;
  const singles = value.split("'").length - 1;
  if (doubles <= singles) return json;
  const body = json
    .slice(1, -1)
    .replace(/\\(.)/g, (pair, next) => (next === '"' ? '"' : pair))
    .replace(/'/g, "\\'");
  return `'${body}'`;
}

const source = read(SOURCE);
const asset = read(ASSETS + DOCUMENT);
const start = asset.indexOf(START);
const end = asset.indexOf(END);
if (start < 0 || end < start) throw new Error(`${ASSETS + DOCUMENT}: section markers not found`);
const nextAsset = asset.slice(0, start + START.length) + source.trimEnd() + asset.slice(end);

const manifestPath = `${ASSETS}manifest.json`;
const manifestText = read(manifestPath);
const manifest = JSON.parse(manifestText);
const fileEntry = manifest.files.find((entry) => entry.file === DOCUMENT);
const inputEntry = manifest.inputs.find((entry) => entry.source === SOURCE);
Object.assign(fileEntry, measure(nextAsset));
Object.assign(inputEntry, measure(source));

// The same two records in the module the settings screen imports.
function record(text, anchor, entry) {
  const pattern = new RegExp(`(${anchor}[^{}]*?sha256: )"[0-9a-f]{64}"(,\\s*bytes: )\\d+`);
  if (!pattern.test(text)) throw new Error(`documents.generated.ts: no record for ${anchor}`);
  return text.replace(pattern, `$1"${entry.sha256}"$2${entry.bytes}`);
}
let documents = read(`${FEATURE}documents.generated.ts`);
documents = record(documents, `file: "${DOCUMENT}",\\s*source:`, fileEntry);
documents = record(documents, `source: "${SOURCE}",`, inputEntry);

const textsPath = `${FEATURE}legal-text.generated.ts`;
const texts = read(textsPath);
const key = `  "${DOCUMENT}":\n    `;
const literalStart = texts.indexOf(key) + key.length;
const literalEnd = texts.indexOf("\n", literalStart);
if (literalStart < key.length || literalEnd < 0) throw new Error(`${textsPath}: entry not found`);
const nextTexts = `${texts.slice(0, literalStart)}${quoted(nextAsset)},${texts.slice(literalEnd)}`;

const outputs = [
  [ASSETS + DOCUMENT, nextAsset],
  [manifestPath, `${JSON.stringify(manifest, null, 2)}\n`],
  [`${FEATURE}documents.generated.ts`, documents],
  [textsPath, nextTexts],
];
for (const [path, content] of outputs) {
  if (read(path) === content) continue;
  if (check) {
    console.log(`stale: ${path}; run node app/scripts/sync-legal-notices.mjs`);
    process.exitCode = 1;
  } else {
    fs.writeFileSync(new URL(path, root), content);
    console.log(`wrote ${path}`);
  }
}
