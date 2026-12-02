import type { PDFPageProxy } from "pdfjs-dist";
import { assertPdfTextCurrent, PDF_TEXT_LIMITS, type PdfTextDocument } from "./contracts.js";

export interface PdfTextBudget {
  characters: number;
  items: number;
  stopped: boolean;
  limited: boolean;
}

type PdfTextItem = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>["items"][number];

function appendItems(
  input: readonly PdfTextItem[],
  output: PdfTextDocument["pages"][number]["items"],
  budget: PdfTextBudget,
  position: { index: number },
): void {
  for (const item of input) {
    if (!("str" in item)) continue;
    position.index++;
    if (++budget.items > PDF_TEXT_LIMITS.items) {
      budget.stopped = budget.limited = true;
      return;
    }
    const remaining = Math.max(0, PDF_TEXT_LIMITS.characters - budget.characters);
    const text = item.str.slice(0, remaining);
    if (text.length) output.push({ index: position.index, text });
    budget.characters += text.length;
    if (text.length < item.str.length || budget.characters >= PDF_TEXT_LIMITS.characters) {
      budget.stopped = budget.limited = true;
      return;
    }
  }
}

export async function readPdfPageText(
  page: PDFPageProxy,
  budget: PdfTextBudget,
  signal?: AbortSignal,
): Promise<PdfTextDocument["pages"][number]["items"]> {
  const reader = page.streamTextContent({ includeMarkedContent: false }).getReader();
  const items: PdfTextDocument["pages"][number]["items"] = [];
  const position = { index: 0 };
  try {
    while (!budget.stopped) {
      assertPdfTextCurrent(signal);
      const next = await reader.read();
      assertPdfTextCurrent(signal);
      if (next.done) break;
      appendItems(next.value.items, items, budget, position);
    }
    return items;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
    page.cleanup();
  }
}
