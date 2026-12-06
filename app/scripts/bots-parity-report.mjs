#!/usr/bin/env node
// Runs the Bots parity gate and writes its report. Re-run it after any change to a row or to the
// layout. Exit code: 0 when parity is reached, 1 when it is not, 2 when the manifest itself is
// wrong (a missing row, a cited file that does not exist, a covered row without its proof).
//
//   node scripts/bots-parity-report.mjs [--out <file>] [--date <YYYY-MM-DD>] [--json]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadManifest,
  renderReport,
  summarize,
  validate,
} from "../packages/app/src/features/agent-session/bots/next/parity/gate.mjs";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = join(
  appRoot,
  "packages/app/src/features/agent-session/bots/next/parity/rows.json",
);

function option(name) {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
}

const manifest = loadManifest(manifestPath);
const errors = validate(manifest, appRoot);
const sum = summarize(manifest);
const date = option("--date") ?? new Date().toISOString().slice(0, 10);

if (process.argv.includes("--json")) {
  process.stdout.write(`${JSON.stringify({ ...sum, errors }, null, 2)}\n`);
} else {
  const report = renderReport(manifest, errors, date);
  const out = option("--out");
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(resolve(out), report, "utf8");
  }
  process.stdout.write(
    `Bots parity: ${sum.reached ? "REACHED" : "NOT reached"}. ` +
      `${sum.counts.covered} covered, ${sum.counts.partial} partial, ${sum.counts["not-covered"]} not covered ` +
      `of ${sum.total} rows; open preconditions: ${sum.openPreconditions.join(", ") || "none"}; ` +
      `manifest problems: ${errors.length}.\n`,
  );
  if (errors.length > 0)
    process.stdout.write(`${errors.map((error) => `  ${error}`).join("\n")}\n`);
  if (out) process.stdout.write(`Report written to ${resolve(out)}\n`);
}

if (errors.length > 0) process.exit(2);
process.exit(sum.reached ? 0 : 1);
