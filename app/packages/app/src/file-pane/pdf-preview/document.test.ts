import { expect, test } from "vitest";
import { createPdfDocument, PDF_VIEWER_CSP, type PdfViewerLabels } from "./document";
import { allowPdfDocument } from "./navigation";

test("embeds bytes and hostile labels only as escaped data, with a closed network policy", () => {
  const malicious = '</script><img src="https://example.invalid/leak">';
  const html = createPdfDocument({
    bytes: new TextEncoder().encode(malicious),
    labels: { failed: malicious } as PdfViewerLabels,
    theme: {
      background: "#fff",
      foreground: "#000",
      muted: "#666",
      control: "#eee",
      border: "#aaa",
      accent: "blue",
      fontSize: 14,
      spacing: 8,
      radius: 4,
      groupRadius: 8,
      surface: "#fafafa",
      highlight: "#ddd",
      disabled: "#aaa",
      fontFamily: "system-ui",
      inset: 2,
      controlSize: 32,
      touchSize: 44,
      iconSize: 16,
    },
    runtime: 'const label = "</script>";',
  });
  expect(html).not.toContain(malicious);
  expect(html.match(/<script\b/g)).toHaveLength(2);
  expect(html.match(/<\/script>/g)).toHaveLength(2);
  expect(html).toContain('const label = "<\\/script>";');
  expect(PDF_VIEWER_CSP).toContain("connect-src 'none'");
  expect(PDF_VIEWER_CSP).toContain("object-src 'none'");
  expect(PDF_VIEWER_CSP).toContain("form-action 'none'");
  expect(PDF_VIEWER_CSP).not.toContain("'unsafe-eval'");
});

test("native navigation allows only the supplied blank document", () => {
  expect(allowPdfDocument({ url: "about:blank" })).toBe(true);
  for (const url of [
    "https://example.invalid",
    "http://localhost:1234",
    "file:///private/file",
    "data:text/html,hello",
    "javascript:alert(1)",
    "amble://workspace",
    "intent://open",
  ]) {
    expect(allowPdfDocument({ url })).toBe(false);
  }
});
