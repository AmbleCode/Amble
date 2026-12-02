export const PDF_TEXT_LIMITS = {
  bytes: 10 * 1024 * 1024,
  pages: 200,
  items: 100_000,
  characters: 1_000_000,
} as const;

export interface PdfTextDocument {
  pages: { number: number; items: { index: number; text: string }[] }[];
  pageCount: number;
  limited: boolean;
}

export class PdfTextError extends Error {
  constructor(
    public readonly code:
      | "PDF_TEXT_INVALID"
      | "PDF_TEXT_LIMIT"
      | "PDF_TEXT_ENCRYPTED"
      | "PDF_TEXT_CANCELLED",
  ) {
    super(code);
    this.name = "PdfTextError";
  }
}

export function assertPdfTextCurrent(signal?: AbortSignal): void {
  if (signal?.aborted) throw new PdfTextError("PDF_TEXT_CANCELLED");
}
