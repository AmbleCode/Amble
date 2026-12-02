export const MANAGER_KNOWLEDGE_LIMITS = {
  sourcesPerPage: 12,
  textBytes: 64 * 1024,
  spreadsheetBytes: 8 * 1024 * 1024,
  documentBytes: 16 * 1024 * 1024,
  pdfBytes: 10 * 1024 * 1024,
  totalBytes: 32 * 1024 * 1024,
  passages: 30,
  passageCharacters: 1200,
  totalCharacters: 24_000,
  decodeMilliseconds: 15_000,
} as const;

const text = new Set(["md", "mdx", "txt", "json", "yaml", "yml", "toml"]);
const spreadsheets = new Set(["xlsx", "xls", "xlsm", "xlsb", "numbers", "ods", "csv", "tsv"]);
const office = new Set(["doc", "docx", "odt", "rtf", "ppt", "pptx", "odp"]);
const apple = new Set(["pages", "key", "keynote"]);

export function managerSourceFormat(path: string): string | undefined {
  const extension = path.split(".").at(-1)?.toLowerCase();
  return extension &&
    (text.has(extension) ||
      spreadsheets.has(extension) ||
      office.has(extension) ||
      apple.has(extension) ||
      extension === "pdf")
    ? extension
    : undefined;
}

export function managerSourceMaxBytes(format: string): number {
  if (text.has(format)) return MANAGER_KNOWLEDGE_LIMITS.textBytes;
  if (spreadsheets.has(format)) return MANAGER_KNOWLEDGE_LIMITS.spreadsheetBytes;
  if (format === "pdf") return MANAGER_KNOWLEDGE_LIMITS.pdfBytes;
  if (office.has(format) || apple.has(format)) return MANAGER_KNOWLEDGE_LIMITS.documentBytes;
  return 0;
}

export function isManagerTextFormat(format: string): boolean {
  return text.has(format);
}

/** Selection hygiene supplements, and never replaces, the host filesystem policy. */
export function isManagerSourcePath(path: string): boolean {
  return (
    path.length > 0 &&
    path.length <= 2048 &&
    !/[\\:]/.test(path) &&
    !Array.from(path).some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    ) &&
    path
      .split("/")
      .every(
        (part) =>
          !!part &&
          part !== "." &&
          part !== ".." &&
          !part.startsWith(".") &&
          !["node_modules", "dist", "build", "coverage"].includes(part.toLowerCase()) &&
          !/(?:secret|credential|password|private[-_.]?key)/i.test(part),
      )
  );
}
