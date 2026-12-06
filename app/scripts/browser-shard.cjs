#!/usr/bin/env node
/**
 * Print the browser test files that belong to one shard.
 *
 * Vitest shards by taking the sha1 of each spec path (relative to the package root, with a
 * leading slash), sorting those hashes, and slicing the list into contiguous shards. This
 * reproduces that order exactly so the CI job can run each file in its own Vitest process:
 * a shared browser pool can wedge after a number of files, and a fresh process per file
 * bounds that to one file. Run from the app package directory.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = process.cwd();
const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.browser\.(test|spec)\.(ts|tsx)$/.test(entry.name))
      files.push("/" + path.relative(root, full).split(path.sep).join("/"));
  }
})("src");

const hashed = files
  .map((spec) => ({
    spec,
    hash: crypto.createHash("sha1").update(spec, "utf8").digest("hex"),
  }))
  .sort((a, b) => (a.hash < b.hash ? -1 : Number(a.hash > b.hash)));

const index = Number(process.env.SHARD_INDEX);
const count = Number(process.env.SHARD_COUNT);
if (!Number.isInteger(index) || !Number.isInteger(count) || index < 1 || count < 1) {
  console.error("Set SHARD_INDEX (1-based) and SHARD_COUNT.");
  process.exit(2);
}

const base = Math.floor(hashed.length / count);
const remainder = hashed.length % count;
let start;
let end;
if (remainder >= index) {
  const size = base + 1;
  start = size * (index - 1);
  end = size * index;
} else {
  start = remainder * (base + 1) + (index - remainder - 1) * base;
  end = start + base;
}

process.stdout.write(
  hashed
    .slice(start, end)
    .map(({ spec }) => spec.slice(1))
    .join("\n"),
);
