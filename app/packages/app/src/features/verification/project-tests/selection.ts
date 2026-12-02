/** A project-relative test filename, never shell syntax or a Playwright pattern. */
export function selectedTestPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 240) return null;
  if (!/^[A-Za-z0-9_/-]+(?:\.[A-Za-z0-9_-]+)*\.spec\.[cm]?[jt]s$/.test(value)) return null;
  const parts = value.split("/");
  return parts.some(
    (part) =>
      !part ||
      part === "." ||
      part === ".." ||
      part.startsWith(".") ||
      ["node_modules", "dist", "build", "coverage"].includes(part.toLowerCase()),
  )
    ? null
    : value;
}
