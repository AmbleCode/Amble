// Fails when a lockfile entry could install something other than what was reviewed: a download
// from an unexpected host, over plain HTTP, or without an integrity hash.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// SheetJS publishes `xlsx` only from its own host.
const ALLOWED_ORIGINS = new Set(["https://registry.npmjs.org", "https://cdn.sheetjs.com"]);

// Single reviewed downloads from another host, each pinned to one exact URL and hash. The upstream fork's
// zod-aot fork is published only as a GitHub release tarball (owner approval, 2026-12-22).
const ALLOWED_TARBALLS = new Map([
  [
    "https://github.com/getpaseo/zod-aot/releases/download/v0.21.9-paseo.1/zod-aot-0.21.9-paseo.1.tgz",
    "sha512-+Ohrpy4hVcBJZEt3nYX9s7weJxbPPh+KQ/9u0up3uRPU0sabr2vTNvhliVP+Mt1NFf4s7tWzTq2IsCCSIFByvg==",
  ],
]);

export function lockfileProblems(lockfile) {
  const problems = [];
  for (const [name, entry] of Object.entries(lockfile.packages ?? {})) {
    // Workspace links and bundled packages have nothing to download.
    if (!entry.resolved || entry.link) continue;
    if (ALLOWED_TARBALLS.has(entry.resolved)) {
      if (entry.integrity !== ALLOWED_TARBALLS.get(entry.resolved)) {
        problems.push(`${name}: ${entry.resolved} does not have its reviewed hash`);
      }
      continue;
    }
    const url = URL.canParse(entry.resolved) ? new URL(entry.resolved) : null;
    if (!url || !ALLOWED_ORIGINS.has(url.origin)) {
      problems.push(`${name}: downloads from ${entry.resolved}`);
    } else if (!entry.integrity?.startsWith("sha512-")) {
      problems.push(`${name}: has no sha512 integrity hash`);
    }
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] ?? "package-lock.json";
  const problems = lockfileProblems(JSON.parse(readFileSync(file, "utf8")));
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log(`${file}: every download is from an allowed host and pinned by hash`);
}
