import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function closure(entry: string, visited = new Set<string>()): Set<string> {
  const file = [
    entry,
    `${entry}.ts`,
    `${entry}.tsx`,
    path.join(entry, "index.ts"),
    path.join(entry, "index.tsx"),
  ].find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
  if (!file) throw new Error(`Unresolved relative Manager import: ${entry}`);
  if (visited.has(file)) return visited;
  visited.add(file);
  const code = readFileSync(file, "utf8");
  const imports = [
    ...code.matchAll(/\b(?:import|export)\s+[^;]*?\bfrom\s*["']([^"']+)["']/g),
    ...code.matchAll(/\bimport\(["']([^"']+)["']\)/g),
  ];
  for (const match of imports) {
    const dependency = match[1];
    if (dependency.startsWith(".")) closure(path.resolve(path.dirname(file), dependency), visited);
    else if (dependency.startsWith("@/features/manager-suite/manager/"))
      closure(
        path.join(root, dependency.slice("@/features/manager-suite/manager/".length)),
        visited,
      );
    else if (dependency === "@/features/manager-suite/manager")
      closure(path.join(root, "index.ts"), visited);
  }
  return visited;
}
test.each(["index.ts", "project/index.ts", "project/composer/index.ts"])(
  "%s never imports the optional full page",
  (entry) => {
    const files = [...closure(path.join(root, entry))].map((file) =>
      path.relative(root, file).replaceAll("\\", "/"),
    );
    expect(files).not.toContain("screen.tsx");
    expect(files).not.toContain("navigation-entry.tsx");
    expect(files.some((file) => file.startsWith("page/"))).toBe(false);
  },
);
