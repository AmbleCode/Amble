#!/usr/bin/env node
// Lint ratchet: fails when oxlint reports more errors for any file and rule than the committed
// baseline allows, so the existing backlog cannot grow while it is being paid down.
// `npm run lint` stays the full, failing report of the backlog; this is the gate.
//
//   node scripts/lint-ratchet.mjs                 compare a fresh oxlint run with the baseline
//   node scripts/lint-ratchet.mjs --update        shrink the baseline to the current counts
//   node scripts/lint-ratchet.mjs --update --accept-increases
//                                                 also record increases (prints each one; review
//                                                 the baseline diff like any other change)
//   --input <oxlint.json>                         read `oxlint --format json` output instead of
//                                                 running oxlint
//   --baseline <file>                             default: oxlint-baseline.json beside package.json
//
// Counts are per file and rule, for diagnostics of severity "error" (the ones that fail
// `npm run lint`). Paths are relative to the app directory with forward slashes, so the baseline
// is the same on every platform. Moving a file moves its entries: regenerate with
// `--update --accept-increases` in the same change and the diff shows the move.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { isMainModule } from "./is-main-module.mjs";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_BASELINE = path.join(APP_DIR, "oxlint-baseline.json");
const BASELINE_VERSION = 1;

/** A path relative to the app directory, with forward slashes. */
export function normalizeFile(filename, appDir = APP_DIR) {
  let file = String(filename);
  if (path.isAbsolute(file) || path.win32.isAbsolute(file)) {
    file = path.relative(appDir, file);
  }
  file = file.replace(/\\/g, "/");
  while (file.startsWith("./")) file = file.slice(2);
  return file;
}

/** Counts error diagnostics from `oxlint --format json` output, keyed by file then rule. */
export function countDiagnostics(report, appDir = APP_DIR) {
  const diagnostics = Array.isArray(report) ? report : report?.diagnostics;
  if (!Array.isArray(diagnostics)) {
    throw new Error("oxlint output has no diagnostics array; was it run with --format json?");
  }
  const counts = {};
  for (const diagnostic of diagnostics) {
    if (diagnostic.severity !== "error") continue;
    const file = normalizeFile(diagnostic.filename ?? "<no file>", appDir);
    const rule = diagnostic.code || "<no rule>";
    counts[file] ??= {};
    counts[file][rule] = (counts[file][rule] ?? 0) + 1;
  }
  return sortCounts(counts);
}

function sortCounts(counts) {
  const sorted = {};
  for (const file of Object.keys(counts).sort()) {
    const rules = {};
    for (const rule of Object.keys(counts[file]).sort()) {
      if (counts[file][rule] > 0) rules[rule] = counts[file][rule];
    }
    if (Object.keys(rules).length > 0) sorted[file] = rules;
  }
  return sorted;
}

function total(counts) {
  let sum = 0;
  for (const rules of Object.values(counts)) for (const n of Object.values(rules)) sum += n;
  return sum;
}

/**
 * Compares current counts with the baseline. `increases` fail the ratchet; `decreases` are
 * backfill the baseline can be shrunk by.
 */
export function compare(baseline, current) {
  const increases = [];
  const decreases = [];
  const files = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const file of [...files].sort()) {
    const rules = new Set([
      ...Object.keys(baseline[file] ?? {}),
      ...Object.keys(current[file] ?? {}),
    ]);
    for (const rule of [...rules].sort()) {
      const allowed = baseline[file]?.[rule] ?? 0;
      const found = current[file]?.[rule] ?? 0;
      if (found > allowed) increases.push({ file, rule, allowed, found });
      else if (found < allowed) decreases.push({ file, rule, allowed, found });
    }
  }
  return { increases, decreases };
}

/**
 * The next baseline: each entry is the lower of the baseline and the current count. With
 * `acceptIncreases`, the current count wins everywhere.
 */
export function nextBaseline(baseline, current, { acceptIncreases = false } = {}) {
  if (acceptIncreases) return sortCounts(structuredClone(current));
  const next = {};
  for (const [file, rules] of Object.entries(baseline)) {
    for (const [rule, allowed] of Object.entries(rules)) {
      const found = Math.min(allowed, current[file]?.[rule] ?? 0);
      if (found > 0) (next[file] ??= {})[rule] = found;
    }
  }
  return sortCounts(next);
}

export function serializeBaseline(counts, linterVersion) {
  const document = {
    version: BASELINE_VERSION,
    note: "Allowed oxlint errors per file and rule. Shrink with `node scripts/lint-ratchet.mjs --update`; never grow it to pass CI.",
    oxlint: linterVersion ?? null,
    total: total(counts),
    files: counts,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function parseBaseline(text) {
  const document = JSON.parse(text);
  if (document.version !== BASELINE_VERSION || typeof document.files !== "object") {
    throw new Error(`unsupported lint baseline (expected version ${BASELINE_VERSION})`);
  }
  return sortCounts(document.files);
}

const formatEntry = ({ file, rule, allowed, found }) =>
  `  ${file}  ${rule}  ${allowed} -> ${found}`;

function oxlintBin() {
  return path.join(APP_DIR, "node_modules", "oxlint", "bin", "oxlint");
}

function runOxlint() {
  const result = spawnSync(process.execPath, [oxlintBin(), "--format", "json"], {
    cwd: APP_DIR,
    encoding: "utf8",
    maxBuffer: 1 << 30,
  });
  if (result.error) throw result.error;
  const start = result.stdout.indexOf("{");
  if (start < 0) {
    throw new Error(`oxlint produced no JSON (exit ${result.status}):\n${result.stderr}`);
  }
  return JSON.parse(result.stdout.slice(start));
}

/** The installed oxlint version, else the version app/package.json pins. */
function oxlintVersion() {
  const read = (file) => JSON.parse(readFileSync(path.join(APP_DIR, file), "utf8"));
  try {
    return read("node_modules/oxlint/package.json").version;
  } catch {
    return read("package.json").devDependencies?.oxlint ?? null;
  }
}

function parseArgs(argv) {
  const options = {
    update: false,
    acceptIncreases: false,
    input: null,
    baseline: DEFAULT_BASELINE,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--update") options.update = true;
    else if (arg === "--accept-increases") options.acceptIncreases = true;
    else if (arg === "--input") options.input = argv[++i];
    else if (arg === "--baseline") options.baseline = path.resolve(argv[++i]);
    else throw new Error(`unknown argument: ${arg}`);
  }
  if (options.acceptIncreases && !options.update) {
    throw new Error("--accept-increases only applies with --update");
  }
  return options;
}

export function main(argv = process.argv.slice(2), log = console) {
  const options = parseArgs(argv);
  const report = options.input ? JSON.parse(readFileSync(options.input, "utf8")) : runOxlint();
  const current = countDiagnostics(report);

  let baseline = {};
  try {
    baseline = parseBaseline(readFileSync(options.baseline, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (!options.update || !options.acceptIncreases) {
      log.error(
        `No lint baseline at ${options.baseline}. Create one with --update --accept-increases.`,
      );
      return 1;
    }
  }

  const { increases, decreases } = compare(baseline, current);

  if (options.update) {
    if (increases.length > 0 && !options.acceptIncreases) {
      log.error(`Not updating: ${increases.length} file/rule count(s) are above the baseline:`);
      for (const entry of increases) log.error(formatEntry(entry));
      log.error("Fix them, or rerun with --update --accept-increases to record them on purpose.");
      return 1;
    }
    if (increases.length > 0) {
      log.log(`Recording ${increases.length} increase(s) on request:`);
      for (const entry of increases) log.log(formatEntry(entry));
    }
    const next = nextBaseline(baseline, current, options);
    writeFileSync(options.baseline, serializeBaseline(next, oxlintVersion()));
    log.log(
      `Lint baseline: ${total(baseline)} -> ${total(next)} errors (${decreases.length} file/rule count(s) lowered).`,
    );
    return 0;
  }

  log.log(
    `oxlint errors: ${total(current)} now, ${total(baseline)} allowed by ${path.basename(options.baseline)}.`,
  );
  if (increases.length > 0) {
    log.error(`\nNew lint errors above the baseline (file  rule  allowed -> found):`);
    for (const entry of increases) log.error(formatEntry(entry));
    log.error("\nFix these before merging. Run `npm run lint` for the messages and locations.");
    return 1;
  }
  if (decreases.length > 0) {
    log.log(
      `${decreases.length} file/rule count(s) are below the baseline. Lock the progress in with \`node scripts/lint-ratchet.mjs --update\`.`,
    );
  }
  log.log("No new lint errors.");
  return 0;
}

if (isMainModule(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
