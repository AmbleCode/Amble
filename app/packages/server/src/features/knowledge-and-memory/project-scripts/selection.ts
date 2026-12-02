import type { ProjectScriptEntries } from "./sources.js";

const DEFAULT_LIMIT = 5;
const COMMON_NAMES = [
  "dev",
  "start",
  "serve",
  "run",
  "web",
  "desktop",
  "build",
  "test",
  "lint",
  "typecheck",
  "type-check",
  "check",
  "format",
  "preview",
];

function priority(name: string, entry: ProjectScriptEntries[string]): number {
  const normalized = name.toLowerCase();
  // A root task is usually the project's aggregate entry point. Nested package
  // tasks and runner prefixes remain useful fallbacks when it has no such task.
  const task = normalized
    .replace(/^(make|just|task|deno|composer|procfile|go|cargo|django):/, "")
    .replace(/^(scripts|bin)\//, "")
    .replace(/\.(sh|ps1|py|cmd|bat)$/, "");
  const nested = task.includes("/");
  const localName = nested ? task.slice(task.indexOf(":") + 1) : task;
  const scopePenalty = nested ? 200 : 0;
  if (entry.type === "service") return scopePenalty;
  const exact = COMMON_NAMES.indexOf(localName);
  if (exact >= 0) return scopePenalty + 10 + exact;
  // Recognize dev:web and test-unit without selecting pre/post hooks, release,
  // deployment, audits or arbitrary maintenance tasks to fill an empty slot.
  const prefix = COMMON_NAMES.findIndex((common) =>
    [":", "-", "_"].some((separator) => localName.startsWith(common + separator)),
  );
  return prefix < 0 ? Infinity : scopePenalty + 100 + prefix;
}

/** A short initial menu; explicit saved entries are merged by the config owner. */
export function selectDefaultProjectScripts(
  discovered: ProjectScriptEntries,
): ProjectScriptEntries {
  const entries = Object.entries(discovered);
  if (entries.length <= DEFAULT_LIMIT) return discovered;
  return Object.fromEntries(
    entries
      .map(([name, entry]) => ({ name, entry, rank: priority(name, entry) }))
      .filter(({ rank }) => Number.isFinite(rank))
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
      .slice(0, DEFAULT_LIMIT)
      .map(({ name, entry }) => [name, entry]),
  );
}
