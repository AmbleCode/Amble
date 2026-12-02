import { legalDocuments } from "./documents.generated";

export { legalDocuments };
export type LegalDocument = (typeof legalDocuments)[number];
export type LegalDocumentFile = LegalDocument["file"];

/**
 * Local asset schemes a packaged loader may read without touching the network.
 * Development asset URLs resolve to Metro over http, which the platform loader
 * resolves to a local file before it reads the notice.
 */
export function isLocalLegalAssetUri(uri: string): boolean {
  return /^(file|asset|content):/i.test(uri);
}
