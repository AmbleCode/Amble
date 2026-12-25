import { describe, expect, it } from "vitest";

import { PreviewDiagnosticEntrySchema, PreviewDiagnosticsRequestSchema } from "./client-preview.js";

describe("preview diagnostics", () => {
  it("accepts native media denial without carrying requested origins or resource details", () => {
    const entry = {
      occurredAt: 1,
      source: "amble-mobile",
      level: "warning",
      code: "RUNTIME_CAPABILITY_DENIED",
    };
    expect(PreviewDiagnosticEntrySchema.parse(entry)).toEqual(entry);
    expect(
      PreviewDiagnosticEntrySchema.safeParse({ ...entry, origin: "https://private.test" }).success,
    ).toBe(false);
  });
  it("accepts bounded structured client evidence", () => {
    expect(
      PreviewDiagnosticsRequestSchema.parse({
        type: "amble.preview.diagnostics",
        credential: "paired-device-credential",
        remote: { workspaceId: "workspace", scriptName: "web" },
        entries: [
          {
            occurredAt: 1_789_000_000_000,
            source: "generated-app",
            level: "error",
            code: "GENERATED_APP_CONSOLE_ERROR",
            line: 42,
            messageLength: 31,
            fingerprint: "a".repeat(64),
          },
        ],
      }).entries[0],
    ).toMatchObject({ code: "GENERATED_APP_CONSOLE_ERROR", line: 42 });
  });

  it("cannot carry console text, source, URLs, or arbitrary codes", () => {
    const base = {
      occurredAt: 1,
      source: "generated-app",
      level: "error",
      code: "GENERATED_APP_CONSOLE_ERROR",
    } as const;

    for (const unsafe of [
      { ...base, message: "token=secret" },
      { ...base, url: "https://example.test/?token=secret" },
      { ...base, sourceText: "process.env.SECRET" },
      { ...base, code: "WHATEVER_THE_PAGE_SUPPLIED" },
    ]) {
      expect(PreviewDiagnosticEntrySchema.safeParse(unsafe).success).toBe(false);
    }
  });

  it("rejects unbounded batches and malformed fingerprints", () => {
    const entry = {
      occurredAt: 1,
      source: "amble-mobile",
      level: "info",
      code: "PREVIEW_MOBILE_OPEN_FAILED",
    } as const;
    expect(
      PreviewDiagnosticsRequestSchema.safeParse({
        type: "amble.preview.diagnostics",
        credential: "credential",
        entries: Array.from({ length: 17 }, () => entry),
      }).success,
    ).toBe(false);
    expect(
      PreviewDiagnosticEntrySchema.safeParse({ ...entry, fingerprint: "not-a-hash" }).success,
    ).toBe(false);
  });
});
