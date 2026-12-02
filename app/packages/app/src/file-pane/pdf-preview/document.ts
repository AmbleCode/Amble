import { fromByteArray } from "base64-js";

export interface PdfViewerLabels {
  previous: string;
  next: string;
  page: string;
  zoom: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
  options: string;
  continuous: string;
  single: string;
  download: string;
  print: string;
  preparingPrint: string;
  printFailed: string;
  loading: string;
  failed: string;
  password: string;
  unlock: string;
  wrongPassword: string;
}

export interface PdfViewerTheme {
  background: string;
  foreground: string;
  muted: string;
  control: string;
  border: string;
  accent: string;
  fontSize: number;
  spacing: number;
  radius: number;
  groupRadius: number;
  surface: string;
  highlight: string;
  disabled: string;
  fontFamily: string;
  inset: number;
  controlSize: number;
  touchSize: number;
  iconSize: number;
}

// The document contains only Amble's bundled renderer; PDF scripts/links are never
// installed. No remote fonts, analytics, PDF services or document uploads.
export const PDF_VIEWER_CSP =
  "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

export function createPdfDocument(input: {
  bytes: Uint8Array;
  runtime: string;
  labels: PdfViewerLabels;
  theme: PdfViewerTheme;
  thumbnail?: boolean;
  documentId?: string;
  download?: boolean;
  print?: boolean;
}): string {
  const config = JSON.stringify({
    data: fromByteArray(input.bytes),
    labels: input.labels,
    theme: input.theme,
    thumbnail: input.thumbnail === true,
    documentId: input.documentId ?? "",
    download: !input.thumbnail && input.download === true,
    print: !input.thumbnail && input.print === true,
  }).replaceAll("<", "\\u003c");
  // Escape script terminators even inside dependency comments/string literals.
  const runtime = input.runtime.replace(/<\/script/gi, "<\\/script");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${PDF_VIEWER_CSP}"></head><body><script id="pdf-config" type="application/json">${config}</script><script>${runtime}</script></body></html>`;
}
