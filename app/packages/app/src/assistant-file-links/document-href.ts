import { isAbsolutePath } from "@/utils/path";
import { resolveMarkdownFileDirectory } from "@/components/markdown/image-source";
import { parseInlinePathToken } from "./parse";

/**
 * Directory that authored links in a document resolve from. `relativePathBase` is the
 * resolver input; a panel that only knows its document path derives it here.
 */
export function documentRelativePathBase(context: {
  documentPath?: string;
  workspaceRoot?: string;
}): string | undefined {
  if (context.documentPath === undefined) return undefined;
  return (
    resolveMarkdownFileDirectory({
      markdownPath: context.documentPath,
      workspaceRoot: context.workspaceRoot,
    }) ?? undefined
  );
}

/**
 * Document links name exact siblings, never a fuzzy filename elsewhere in the project. Absolute,
 * home-relative and scheme hrefs pass through unchanged; invalid local hrefs return null.
 */
export function normalizeDocumentHref(href: string, hasBase: boolean): string | null {
  const value = href.trim();
  if (!value || value.startsWith("#")) return value;
  const inline = parseInlinePathToken(value);
  if (
    isAbsolutePath(value) ||
    value.startsWith("~/") ||
    (!inline && /^[A-Za-z][A-Za-z0-9+.-]*:/.test(value))
  ) {
    return value;
  }
  // Queries are not filesystem names; preserve the existing local-link rejection.
  if (!hasBase || value.includes("?") || Array.from(value).some(isControlCharacter)) return null;
  return value.replaceAll("\\", "/");
}

function isControlCharacter(character: string): boolean {
  const code = character.charCodeAt(0);
  return code < 32 || code === 127;
}
