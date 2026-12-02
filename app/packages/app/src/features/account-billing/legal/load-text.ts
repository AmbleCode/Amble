import type { LegalDocumentFile } from "./documents";

/**
 * The generated notice bodies are ~1.4 MB. They load through a dynamic import so
 * the initial web bundle splits them into an on-demand chunk. Native never calls
 * this: `load-document.native.ts` reads the packaged `.txt` assets instead, so the
 * text module stays out of the native bundle entirely.
 */
export async function loadLegalDocumentText(file: LegalDocumentFile): Promise<string> {
  const { legalDocumentTexts } = await import("./legal-text.generated");
  const text = legalDocumentTexts[file];
  if (typeof text !== "string") {
    throw new Error("LEGAL_ASSET_UNAVAILABLE");
  }
  return text;
}
