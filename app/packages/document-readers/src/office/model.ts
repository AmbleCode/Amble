export type OfficeBlock =
  | {
      kind: "paragraph" | "heading" | "list-item";
      text: string;
      level?: number;
    }
  | { kind: "table"; rows: string[][] };

export interface OfficeDocument {
  format: string;
  pages: { title: string; blocks: OfficeBlock[] }[];
  presentation: boolean;
  limitations: string;
}

export const OFFICE_LIMITS = {
  compressedBytes: 16 * 1024 * 1024,
  expandedBytes: 32 * 1024 * 1024,
  memberBytes: 8 * 1024 * 1024,
  members: 2000,
  nodes: 100000,
  depth: 100,
  text: 1000000,
  blocks: 10000,
  slides: 200,
  tableCells: 20000,
  xmlTagCharacters: 65536,
  attributesPerTag: 256,
  attributes: 100000,
} as const;

export class OfficeReadError extends Error {
  constructor(
    public readonly code:
      | "OFFICE_INVALID"
      | "OFFICE_LIMIT"
      | "OFFICE_ENCRYPTED"
      | "OFFICE_UNSUPPORTED",
  ) {
    super(
      {
        OFFICE_INVALID: "This document is malformed or damaged.",
        OFFICE_LIMIT: "This document exceeds the preview limits.",
        OFFICE_ENCRYPTED: "Encrypted documents cannot be previewed.",
        OFFICE_UNSUPPORTED: "This document format cannot be previewed.",
      }[code],
    );
  }
}
