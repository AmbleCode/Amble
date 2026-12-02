#!/usr/bin/env node
// Fails when a licence file, notice, manifest or locked dependency breaks the rules in
// lib/licence-check.mjs. Needs Git and Node.js only:
//
//   node scripts/check-licences.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkLicences } from "./lib/licence-check.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
// Tracked files and new files that are not ignored. Symbolic links are skipped.
const paths = execFileSync(
  "git",
  ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { maxBuffer: 1 << 28 },
)
  .toString("utf8")
  .split("\0")
  .filter((file) => {
    if (!file) return false;
    const stat = fs.lstatSync(path.join(root, file), { throwIfNoEntry: false });
    return stat?.isFile() === true;
  });

const problems = checkLicences({
  paths,
  read: (file) => fs.readFileSync(path.join(root, file)),
});
for (const problem of problems) console.log(`problem: ${problem}`);
console.log(`${paths.length} files checked, ${problems.length} problems.`);
if (problems.length) process.exitCode = 1;
