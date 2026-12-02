import { describe, expect, it } from "vitest";
import type { PreviewDiagnosticEntry } from "@getpaseo/protocol/client-preview";
import {
  describePreviewCode,
  formatPreviewDiagnostics,
  previewErrorPrimaryText,
} from "./preview-error-format";

const entry: PreviewDiagnosticEntry = {
  occurredAt: 1_789_000_000_000,
  source: "generated-app",
  level: "error",
  code: "PREVIEW_WEB_HTTP_FAILED",
  status: 500,
};

describe("describePreviewCode", () => {
  it("explains known codes", () => {
    expect(describePreviewCode("PREVIEW_WEB_HTTP_FAILED")).toMatch(/HTTP error/i);
  });
  it("falls back for unknown codes", () => {
    expect(describePreviewCode("SOMETHING_NEW")).toMatch(/reported this code/i);
  });
});

describe("previewErrorPrimaryText", () => {
  it("leads with the plain sentence in Guided and the raw code in Developer", () => {
    expect(previewErrorPrimaryText("PREVIEW_WEB_HTTP_FAILED", true)).toMatch(/HTTP error/i);
    expect(previewErrorPrimaryText("PREVIEW_WEB_HTTP_FAILED", false)).toBe(
      "PREVIEW_WEB_HTTP_FAILED",
    );
  });
});

describe("formatPreviewDiagnostics", () => {
  it("is empty without entries", () => {
    expect(formatPreviewDiagnostics([])).toBe("");
  });
  it("lists codes with source and status detail", () => {
    const text = formatPreviewDiagnostics([entry]);
    expect(text).toContain("Recent app preview errors (1):");
    expect(text).toContain("PREVIEW_WEB_HTTP_FAILED");
    expect(text).toContain("generated-app");
    expect(text).toContain("status 500");
  });
});
