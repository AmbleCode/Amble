import { LocalPdfAssets } from "./assets.js";
import {
  assertPdfTextCurrent,
  PDF_TEXT_LIMITS,
  PdfTextError,
  type PdfTextDocument,
} from "./contracts.js";
import { readPdfPageText, type PdfTextBudget } from "./text.js";

/** Node-only, lazy PDF.js text extraction. No renderer, network, actions or OCR. */
export async function readPdfText(
  input: Uint8Array,
  options: { signal?: AbortSignal } = {},
): Promise<PdfTextDocument> {
  assertPdfTextCurrent(options.signal);
  if (!input.length || input.length > PDF_TEXT_LIMITS.bytes)
    throw new PdfTextError("PDF_TEXT_LIMIT");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  assertPdfTextCurrent(options.signal);
  const task = getDocument({
    data: Uint8Array.from(input),
    BinaryDataFactory: LocalPdfAssets,
    useWorkerFetch: false,
    stopAtErrors: true,
    enableXfa: false,
    disableFontFace: true,
    useSystemFonts: false,
    useWasm: false,
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
    verbosity: 0,
  });
  const cancel = () => {
    void task.destroy().catch(() => undefined);
  };
  options.signal?.addEventListener("abort", cancel, { once: true });
  try {
    assertPdfTextCurrent(options.signal);
    const pdf = await task.promise;
    assertPdfTextCurrent(options.signal);
    const output: PdfTextDocument = {
      pages: [],
      pageCount: pdf.numPages,
      limited: pdf.numPages > PDF_TEXT_LIMITS.pages,
    };
    const budget: PdfTextBudget = { characters: 0, items: 0, stopped: false, limited: false };
    for (let number = 1; number <= Math.min(pdf.numPages, PDF_TEXT_LIMITS.pages); number++) {
      assertPdfTextCurrent(options.signal);
      const page = await pdf.getPage(number);
      assertPdfTextCurrent(options.signal);
      const items = await readPdfPageText(page, budget, options.signal);
      output.pages.push({ number, items });
      if (budget.stopped) break;
    }
    output.limited ||= budget.limited;
    assertPdfTextCurrent(options.signal);
    return output;
  } catch (error) {
    assertPdfTextCurrent(options.signal);
    if (error instanceof PdfTextError) throw error;
    if (error instanceof Error && error.name === "PasswordException")
      throw new PdfTextError("PDF_TEXT_ENCRYPTED");
    throw new PdfTextError("PDF_TEXT_INVALID");
  } finally {
    options.signal?.removeEventListener("abort", cancel);
    await task.destroy().catch(() => undefined);
  }
}
