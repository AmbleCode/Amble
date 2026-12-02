#!/usr/bin/env node
// Keeps the Apache-2.0 section 4(b) change notices true as the code changes.
//
//   node scripts/check-change-notices.mjs           fail when a notice is missing
//   node scripts/check-change-notices.mjs --write   add missing notices and update the records
//
// app/UNMODIFIED-FILES.sha256 lists the files of the original Apache-2.0 software that are still
// unchanged. Changing one moves it to app/MODIFICATIONS.md and, where the file allows a comment,
// adds the notice at its top. When you move or rename a file named in either record, update the
// record by hand: a move cannot be detected from content alone.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  MODIFICATIONS,
  NOTICE_TEXT,
  UNMODIFIED,
  addNotice,
  contentHash,
  noticeLine,
  parseModifications,
  parseUnmodified,
  renderModifications,
  renderUnmodified,
} from "./lib/change-notices.mjs";

export function checkChangeNotices(root, { write = false } = {}) {
  const abs = (p) => path.join(root, p);
  const read = (p) => fs.readFileSync(abs(p));
  const modified = parseModifications(read(MODIFICATIONS).toString("utf8"));
  const unmodified = parseUnmodified(read(UNMODIFIED).toString("utf8"));
  const problems = [];
  let changed = false;

  for (const [file, hash] of unmodified) {
    if (!fs.existsSync(abs(file))) {
      problems.push(`${file}: listed as unmodified but missing; update the records`);
      if (write) {
        unmodified.delete(file);
        changed = true;
      }
    } else if (contentHash(read(file)) !== hash) {
      problems.push(`${file}: changed without a notice`);
      if (write) {
        unmodified.delete(file);
        modified.set(file, null);
        changed = true;
      }
    }
  }

  for (const file of [...modified.keys()]) {
    if (!fs.existsSync(abs(file))) {
      problems.push(`${file}: listed as modified but missing; update ${MODIFICATIONS}`);
      if (write) {
        modified.delete(file);
        changed = true;
      }
      continue;
    }
    if (!noticeLine(file)) continue;
    const text = read(file).toString("utf8");
    if (!text.includes(NOTICE_TEXT)) {
      problems.push(`${file}: missing the notice "${NOTICE_TEXT}"`);
      if (write) fs.writeFileSync(abs(file), addNotice(file, text));
    }
  }

  if (write && changed) {
    fs.writeFileSync(abs(MODIFICATIONS), renderModifications(modified));
    fs.writeFileSync(abs(UNMODIFIED), renderUnmodified(unmodified));
  }
  return { problems, modified: modified.size, unmodified: unmodified.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const write = process.argv.includes("--write");
  const result = checkChangeNotices(root, { write });
  for (const problem of result.problems) console.log(`${write ? "fixed" : "problem"}: ${problem}`);
  console.log(`${result.modified} modified files, ${result.unmodified} unmodified files recorded.`);
  if (!write && result.problems.length) process.exitCode = 1;
}
