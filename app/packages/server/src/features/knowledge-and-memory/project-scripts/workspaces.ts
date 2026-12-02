import { object, yaml, type ScriptMetadataReader } from "./metadata.js";

const IGNORED = new Set([
  "node_modules",
  ".git",
  ".paseo",
  ".amble",
  ".lyre",
  ".expo",
  ".next",
  "dist",
  "build",
  "vendor",
  ".venv",
  "coverage",
]);
export const MAX_WORKSPACE_DIRECTORIES = 128;
const SAFE_PATH = /^[a-zA-Z0-9_@. /-]+$/;

function safePattern(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-zA-Z0-9_@.* /!-]+$/.test(value) &&
    !value.split("/").some((segment) => segment === ".." || IGNORED.has(segment)) &&
    !value.startsWith("/")
  );
}

function matcher(pattern: string): RegExp {
  const segments = pattern.replace(/^\.\//, "").replace(/\/$/, "").split("/");
  return new RegExp(
    `^${segments
      .map((segment, i) => {
        if (segment === "**") return i === segments.length - 1 ? ".*" : "(?:[^/]+/)*";
        return (
          segment.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") +
          (i < segments.length - 1 ? "/" : "")
        );
      })
      .join("")}$`,
  );
}

function searchBases(patterns: string[], excludes: RegExp[]): { found: string[]; queue: string[] } {
  const found: string[] = [];
  const bases = new Set<string>();
  for (const pattern of patterns) {
    const clean = pattern.replace(/^\.\//, "").replace(/\/$/, "");
    const segments = clean.split("/");
    const wildcard = segments.findIndex((segment) => segment.includes("*"));
    if (wildcard < 0) {
      if (!excludes.some((re) => re.test(clean))) found.push(clean);
    } else {
      const base = segments.slice(0, wildcard).join("/");
      if (!excludes.some((re) => re.test(base))) bases.add(base);
    }
  }
  return { found, queue: [...bases].sort() };
}

/** Only declared workspaces, bounded to four levels and excluding generated trees. */
export function declaredWorkspacePaths(
  metadata: Record<string, unknown>,
  reader: ScriptMetadataReader,
): string[] {
  const workspaceField = metadata.workspaces;
  const packagePatterns = Array.isArray(workspaceField)
    ? workspaceField
    : object(workspaceField).packages;
  const pnpmPatterns = yaml(reader.read("pnpm-workspace.yaml")).packages;
  const patterns = [
    ...(Array.isArray(packagePatterns) ? packagePatterns : []),
    ...(Array.isArray(pnpmPatterns) ? pnpmPatterns : []),
  ]
    .filter(safePattern)
    .slice(0, 64);
  const includePatterns = patterns.filter((p) => !p.startsWith("!"));
  const includes = includePatterns.map(matcher);
  const excludes = patterns.filter((p) => p.startsWith("!")).map((p) => matcher(p.slice(1)));
  if (!includes.length) return [];
  const { found, queue } = searchBases(includePatterns, excludes);
  let inspected = 0;
  while (queue.length && inspected++ < MAX_WORKSPACE_DIRECTORIES) {
    const parent = queue.shift()!;
    for (const name of reader.directories(parent || ".")) {
      if (IGNORED.has(name) || name.startsWith(".") || !SAFE_PATH.test(name)) continue;
      const path = parent ? `${parent}/${name}` : name;
      if (excludes.some((re) => re.test(path))) continue;
      if (includes.some((re) => re.test(path))) found.push(path);
      if (path.split("/").length < 4 && queue.length + inspected < MAX_WORKSPACE_DIRECTORIES)
        queue.push(path);
    }
  }
  return [...new Set(found)].sort().slice(0, 64);
}
