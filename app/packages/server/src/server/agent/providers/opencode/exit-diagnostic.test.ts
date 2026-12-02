import { describe, expect, test } from "vitest";
import { appendOutputTail, openCodeExitAccountDiagnostic } from "./exit-diagnostic.js";

describe("openCodeExitAccountDiagnostic", () => {
  test("returns the expired-key line and redacts token-like strings", () => {
    const tail = [
      "booting",
      "401 This API key has expired key=sk-abcdefghijklmnopqrstuvwxyz0123456789",
      "shutting down",
    ].join("\n");
    const out = openCodeExitAccountDiagnostic(tail);
    expect(out).toContain("API key has expired");
    expect(out).not.toContain("abcdefghijklmnopqrstuvwxyz");
  });
  test("redacts short and structured secrets", () => {
    const out = openCodeExitAccountDiagnostic(
      "401 unauthorized Bearer abc123 api_key=shortkey https://u:pw@host/x?token=zz",
    );
    expect(out).not.toMatch(/abc123|shortkey|u:pw|token=zz/);
  });
  test("ignores unrelated stderr", () => {
    expect(
      openCodeExitAccountDiagnostic("segfault\nstack overflow\nout of memory"),
    ).toBeUndefined();
  });
  test("keeps only a bounded tail", () => {
    expect(appendOutputTail("a".repeat(9000), "b").length).toBeLessThanOrEqual(8192);
  });
});
