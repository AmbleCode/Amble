import type { LegalDocument } from "./documents";
import { loadLegalDocumentText } from "./load-text";

export async function loadLegalDocument(document: LegalDocument): Promise<string> {
  return loadLegalDocumentText(document.file);
}
