// The remote developer source reader preserves the legacy text-document policy.
// Full-owner file operations keep their existing behavior.
const excludedFolders = new Set([
  ".git",
  ".hg",
  ".svn",
  ".amble",
  ".lyre",
  ".originai",
  ".paseo",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".next",
  ".expo",
  ".dart_tool",
  ".pub-cache",
  ".cache",
  ".ssh",
  ".aws",
]);
const secretSegment = /(?:secret|credential|password|private[-_.]?key)/i;
const textExtensions =
  /\.(?:[cm]?[jt]sx?|json|md|mdx|txt|html|css|scss|sass|less|yaml|yml|toml|svg|swift|kt|kts|java|c|cc|cpp|cxx|h|hh|hpp|hxx|m|mm|dart)$/i;
export const DEVELOPER_SOURCE_MAX_BYTES = 128 * 1024;
export const DEVELOPER_SPREADSHEET_MAX_BYTES = 8 * 1024 * 1024;

/** XLSX documents inherit every source-path exclusion, without changing text search. */
export function isDeveloperWorkspaceFilePath(relativePath: string, directory = false): boolean {
  return (
    isDeveloperSourcePath(relativePath, directory) ||
    (!directory &&
      /\.xlsx$/i.test(relativePath) &&
      isDeveloperSourcePath(relativePath.replace(/\.xlsx$/i, ".txt")))
  );
}

export function isDeveloperSourcePath(relativePath: string, directory = false): boolean {
  if (directory && (relativePath === "." || relativePath === "")) return true;
  if (
    !relativePath ||
    relativePath.includes("\\") ||
    relativePath.startsWith("/") ||
    /^[a-z]:/i.test(relativePath) ||
    Array.from(relativePath).some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    return false;
  const parts = relativePath.toLowerCase().split("/");
  if (
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        excludedFolders.has(part) ||
        part.startsWith(".env") ||
        secretSegment.test(part),
    )
  )
    return false;
  return directory
    ? parts.every((part) => !part.startsWith("."))
    : textExtensions.test(relativePath);
}
