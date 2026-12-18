// Fails when a lockfile entry could install something other than what was reviewed: a download
// from an unexpected host, over plain HTTP, or without an integrity hash.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// SheetJS publishes `xlsx` only from its own host.
const ALLOWED_ORIGINS = new Set(["https://registry.npmjs.org", "https://cdn.sheetjs.com"]);

export function lockfileProblems(lockfile) {
  const problems = [];
  for (const [name, entry] of Object.entries(lockfile.packages ?? {})) {
    // Workspace links and bundled packages have nothing to download.
    if (!entry.resolved || entry.link) continue;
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
