// The parity gate for the new Bots layout. `rows.json` lists every behaviour the current layout has
// (R1 to R92), says whether the new layout covers it, and names the tests that prove it. This module
// checks that list against the files on disk and decides whether parity is reached. It is plain
// JavaScript so a script can run it without a build step, and the unit test imports it too.
//
// Rules the gate enforces (it never edits a row and never infers a status):
// - every row id is present exactly once, so no row can be dropped;
// - every cited test and mount file exists, and every mount really contains what the row says;
// - a row is "covered" only with a basis: "new-side" needs a test that lives with the new layout,
//   "shared-owner" needs a proof that the new layout mounts the owner, "layout-independent" needs
//   neither because nothing about the layout touches the behaviour;
// - a row that is not "covered" must say what is missing;
// - "accepted" is a gap the owner has decided to ship with: it says what is missing and records the
//   decision with its date, and only then stops blocking;
// - a row may leave the gate only through `outOfGate`, with its reason, and only while the gate
//   itself proves the reason: for a screen no layout mounts, no source file outside its own folder
//   imports it, so the day something mounts it the row has to come back;
// - parity is reached only when every row is covered or accepted and every precondition is met.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const STATUSES = ["covered", "partial", "not-covered", "accepted"];
export const BASES = ["new-side", "shared-owner", "layout-independent"];

/** Test locations that count as "the new layout's own tests" for a `new-side` row. */
const NEW_SIDE_PREFIXES = ["bots:next/", "bots:kit/", "bots:seams/", "e2e:bots-next-"];

/** R1 to R92 with R16 split in two, as the plan lists them. */
export function expectedRowIds() {
  const ids = [];
  for (let number = 1; number <= 92; number += 1) {
    if (number === 16) ids.push("R16a", "R16b");
    else ids.push(`R${number}`);
  }
  return ids;
}

export function loadManifest(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function split(manifest, spec) {
  const colon = spec.indexOf(":");
  const root = manifest.roots[spec.slice(0, colon)];
  if (colon < 1 || root === undefined) return null;
  return `${root}${spec.slice(colon + 1)}`;
}

/** The absolute path a spec names; a `*` in the last segment matches any file name there. */
export function resolveSpec(manifest, repoRoot, spec) {
  const relative = split(manifest, spec);
  if (relative === null) return null;
  const full = join(repoRoot, relative);
  if (!full.includes("*")) return existsSync(full) ? full : null;
  const folder = dirname(full);
  if (!existsSync(folder)) return null;
  const pattern = new RegExp(
    `^${full
      .slice(folder.length + 1)
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*")}$`,
  );
  const found = readdirSync(folder).find((name) => pattern.test(name));
  return found === undefined ? null : join(folder, found);
}

function checkMounts(manifest, repoRoot, row, errors) {
  for (const mount of row.mounts ?? []) {
    const file = resolveSpec(manifest, repoRoot, mount.file);
    if (file === null) errors.push(`${row.id}: mounted file not found: ${mount.file}`);
    else if (!readFileSync(file, "utf8").includes(mount.has))
      errors.push(`${row.id}: ${mount.file} does not contain "${mount.has}"`);
  }
}

function checkBasis(row, errors) {
  if (!BASES.includes(row.basis)) {
    errors.push(`${row.id}: a covered row needs a basis (${BASES.join(", ")})`);
    return;
  }
  const ownTest = row.tests.some((t) => NEW_SIDE_PREFIXES.some((p) => t.startsWith(p)));
  if (row.basis === "new-side" && !ownTest)
    errors.push(`${row.id}: new-side needs a test under ${NEW_SIDE_PREFIXES.join(" or ")}`);
  if (row.basis === "shared-owner" && (row.mounts ?? []).length === 0)
    errors.push(`${row.id}: shared-owner needs a mount proof`);
}

function checkDecision(row, errors) {
  const decided =
    /^\d{4}-\d{2}-\d{2}$/.test(row.decision?.date ?? "") &&
    (row.decision?.text ?? "").trim().length > 20;
  if (row.status === "accepted" && !decided)
    errors.push(`${row.id}: accepted needs the owner's decision and its date`);
  if (row.status !== "accepted" && row.decision !== undefined)
    errors.push(`${row.id}: only an accepted row records a decision`);
}

function checkRow(manifest, repoRoot, row, errors) {
  const where = row.id;
  if (!STATUSES.includes(row.status)) errors.push(`${where}: unknown status "${row.status}"`);
  if (typeof row.title !== "string" || row.title === "") errors.push(`${where}: no title`);
  if (!Array.isArray(row.tests) || row.tests.length === 0) {
    errors.push(`${where}: cites no test`);
    return;
  }
  for (const spec of row.tests) {
    if (resolveSpec(manifest, repoRoot, spec) === null)
      errors.push(`${where}: test not found: ${spec}`);
  }
  const missing = typeof row.missing === "string" ? row.missing.trim() : "";
  if (row.status === "covered" && missing !== "")
    errors.push(`${where}: a covered row cannot list what is missing`);
  if (row.status !== "covered" && missing === "")
    errors.push(`${where}: ${row.status} needs a statement of what is missing`);
  checkDecision(row, errors);
  checkMounts(manifest, repoRoot, row, errors);
  if (row.status === "covered") checkBasis(row, errors);
}

function sourceFiles(folder, skip) {
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = join(folder, entry.name);
    if (skip(full) || NOT_SCREENS.has(entry.name)) continue;
    if (entry.isDirectory()) found.push(...sourceFiles(full, skip));
    else if (/\.(ts|tsx|mts)$/.test(entry.name) && !/\.(test|browser\.test)\./.test(entry.name))
      found.push(full);
  }
  return found;
}

/** Folders of data and generated text that no screen is mounted from. */
const NOT_SCREENS = new Set(["node_modules", "i18n", "assets", "locales"]);
const sourceCache = new Map();

/** The text of every non-test source file under a root, read once for the whole run. */
function sources(root) {
  if (!sourceCache.has(root)) {
    const files = sourceFiles(root, () => false);
    sourceCache.set(
      root,
      files.map((file) => ({ file, text: readFileSync(file, "utf8") })),
    );
  }
  return sourceCache.get(root);
}

/**
 * The files whose text mentions `/<name>`; only these can import it. Git finds them in one quick
 * pass (tracked and new files alike); outside a work tree the sources are read instead.
 */
function mentions(root, name) {
  const needle = `/${name}`;
  const listed = spawnSync(
    "git",
    ["grep", "--untracked", "-l", "-F", needle, "--", "*.ts", "*.tsx", "*.mts"],
    { cwd: root, encoding: "utf8" },
  );
  if (listed.status === 0 || listed.status === 1)
    return listed.stdout
      .split(/\r?\n/)
      .filter((line) => line !== "" && !/\.(test|browser\.test)\./.test(line))
      .map((line) => join(root, line))
      .map((file) => ({ file, text: readFileSync(file, "utf8") }));
  return sources(root).filter(({ text }) => text.includes(needle));
}

/** A row out of the gate says why, and the gate proves the screens are still mounted by no layout. */
function checkOutOfGate(manifest, repoRoot, entry, errors) {
  const where = entry.id;
  if (typeof entry.title !== "string" || entry.title === "") errors.push(`${where}: no title`);
  if (typeof entry.reason !== "string" || entry.reason.trim().length < 60)
    errors.push(`${where}: an out-of-gate row needs its reason`);
  const folder = resolveSpec(manifest, repoRoot, entry.unmounted?.folder ?? "");
  if (folder === null) {
    errors.push(`${where}: unmounted folder not found: ${entry.unmounted?.folder}`);
    return;
  }
  const name = entry.unmounted.folder
    .slice(entry.unmounted.folder.indexOf(":") + 1)
    .split("/")
    .pop();
  // Any import whose path ends at the folder, relative or by alias, from where screens are
  // mounted: the Bots feature and the app's routes and screens.
  const pattern = new RegExp(String.raw`from\s+["'][^"']*/${name}(?:/[^"']*)?["']`);
  for (const spec of entry.unmounted.scan ?? ["bots:"]) {
    const root = resolveSpec(manifest, repoRoot, spec);
    if (root === null) {
      errors.push(`${where}: scanned folder not found: ${spec}`);
      continue;
    }
    for (const { file, text } of mentions(root, name)) {
      if (!file.startsWith(folder) && pattern.test(text))
        errors.push(`${where}: ${file} now imports ${name}, so the row belongs back in the gate`);
    }
  }
}

/** Every problem with the manifest itself (not parity): missing rows, missing files, bad claims. */
export function validate(manifest, repoRoot) {
  const errors = [];
  const outOfGate = manifest.outOfGate ?? [];
  const ids = [...manifest.rows.map((row) => row.id), ...outOfGate.map((entry) => entry.id)];
  for (const entry of outOfGate) checkOutOfGate(manifest, repoRoot, entry, errors);
  for (const id of expectedRowIds()) {
    if (!ids.includes(id)) errors.push(`${id}: row is missing`);
  }
  for (const id of new Set(ids)) {
    if (ids.filter((other) => other === id).length > 1) errors.push(`${id}: listed twice`);
    if (!expectedRowIds().includes(id)) errors.push(`${id}: not a plan row`);
  }
  for (const row of manifest.rows) checkRow(manifest, repoRoot, row, errors);
  for (const pre of manifest.preconditions) {
    const missing = typeof pre.missing === "string" ? pre.missing.trim() : "";
    if (pre.met && missing !== "") errors.push(`${pre.id}: a met precondition lists a gap`);
    if (!pre.met && missing === "") errors.push(`${pre.id}: an open precondition needs its gap`);
    for (const spec of pre.evidence) {
      if (resolveSpec(manifest, repoRoot, spec) === null)
        errors.push(`${pre.id}: evidence not found: ${spec}`);
    }
  }
  return errors;
}

export function summarize(manifest) {
  const counts = { covered: 0, partial: 0, "not-covered": 0, accepted: 0 };
  const basis = { "new-side": 0, "shared-owner": 0, "layout-independent": 0 };
  for (const row of manifest.rows) {
    if (row.status in counts) counts[row.status] += 1;
    if (row.status === "covered" && row.basis in basis) basis[row.basis] += 1;
  }
  const blocking = manifest.rows.filter(
    (row) => row.status !== "covered" && row.status !== "accepted",
  );
  const openPreconditions = manifest.preconditions.filter((pre) => !pre.met);
  return {
    total: manifest.rows.length,
    counts,
    basis,
    blockingRows: blocking.map((row) => row.id),
    openPreconditions: openPreconditions.map((pre) => pre.id),
    reached: blocking.length === 0 && openPreconditions.length === 0,
  };
}

function cell(text) {
  return String(text).replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
}

/** The human report, generated from the manifest and the check; never edited by hand. */
export function renderReport(manifest, errors, date) {
  const sum = summarize(manifest);
  const lines = [
    "# New Bots layout: parity report",
    "",
    `Generated ${date} by the parity gate (\`npm run bots:parity\`). Do not edit by hand: change \`rows.json\` and run it again.`,
    "",
    `**Verdict: ${sum.reached ? "parity reached" : "NOT at parity"}.**`,
    "",
    `- Rows: ${sum.total}. Covered ${sum.counts.covered}, partially covered ${sum.counts.partial}, not covered ${sum.counts["not-covered"]}, accepted by the owner ${sum.counts.accepted}.`,
    `- Covered rows by evidence: ${sum.basis["new-side"]} proven by the new layout's own tests, ${sum.basis["shared-owner"]} by a shared owner the new layout mounts, ${sum.basis["layout-independent"]} layout independent.`,
    `- Open preconditions: ${sum.openPreconditions.length === 0 ? "none" : sum.openPreconditions.join(", ")}.`,
    `- Manifest problems: ${errors.length}.`,
    "",
    "## What this gate checks, and what it does not",
    "",
    "It checks that all 93 plan rows are listed (a row outside the gate is listed with its reason), that every cited test and mount file exists, that a row marked covered names a basis and a proof, and that a row that is not covered says what is missing, and that an accepted gap records the owner's decision. It does not run any test. A passing run of the cited tests is the owner's CI result, and no full-suite result with the switch on exists yet.",
    "",
    "## Out of the gate",
    "",
    ...((manifest.outOfGate ?? []).length === 0
      ? ["None."]
      : (manifest.outOfGate ?? []).map(
          (entry) => `- ${entry.id} ${cell(entry.title)}: ${cell(entry.reason)}`,
        )),
    "",
    "## Preconditions",
    "",
    "| # | Condition | Met | What is missing |",
    "| --- | --- | --- | --- |",
    ...manifest.preconditions.map(
      (pre) =>
        `| ${pre.id} | ${cell(pre.title)} | ${pre.met ? "yes" : "no"} | ${cell(pre.missing || "-")} |`,
    ),
    "",
  ];
  if (errors.length > 0) {
    lines.push("## Manifest problems", "", ...errors.map((error) => `- ${error}`), "");
  }
  lines.push(
    `## Blocking rows (${sum.blockingRows.length})`,
    "",
    "| Row | Behaviour | Status | What is missing |",
    "| --- | --- | --- | --- |",
    ...manifest.rows
      .filter((row) => sum.blockingRows.includes(row.id))
      .map((row) => `| ${row.id} | ${cell(row.title)} | ${row.status} | ${cell(row.missing)} |`),
    "",
    `## Gaps the owner accepted (${sum.counts.accepted})`,
    "",
    "| Row | Behaviour | Decided | Decision | What is not there |",
    "| --- | --- | --- | --- | --- |",
    ...manifest.rows
      .filter((row) => row.status === "accepted")
      .map(
        (row) =>
          `| ${row.id} | ${cell(row.title)} | ${row.decision?.date} | ${cell(row.decision?.text)} | ${cell(row.missing)} |`,
      ),
    "",
    "## Every row",
    "",
    "| Row | Behaviour | Status | Evidence | Tests cited | Caveat |",
    "| --- | --- | --- | --- | --- | --- |",
    ...manifest.rows.map((row) => {
      const evidence = row.status === "covered" ? row.basis : "none";
      const caveat = row.caveat ?? (row.status === "covered" ? "" : row.missing);
      const tests = row.tests.map((spec) => `\`${spec}\``).join("<br>");
      return `| ${row.id} | ${cell(row.title)} | ${row.status} | ${evidence} | ${tests} | ${cell(caveat)} |`;
    }),
    "",
  );
  return lines.join("\n");
}
