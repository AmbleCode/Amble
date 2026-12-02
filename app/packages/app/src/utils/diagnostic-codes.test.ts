import { expect, test } from "vitest";
import { DIAGNOSTIC_CODE_SUCCESSORS, diagnosticCodeFor } from "./diagnostic-codes";

test("every legacy foundation code maps to a descriptive successor", () => {
  for (const [legacy, successor] of Object.entries(DIAGNOSTIC_CODE_SUCCESSORS)) {
    expect(legacy).toMatch(/^[A-Z][A-Z0-9_]{2,63}$/);
    expect(successor).toMatch(/^[A-Z][A-Z0-9_]{2,63}$/);
    expect(successor.split("_").length).toBeGreaterThanOrEqual(3);
    expect(diagnosticCodeFor(legacy)).toBe(successor);
  }
});

test("descriptive and unknown codes pass through unchanged", () => {
  expect(diagnosticCodeFor("PREVIEW_TRANSPORT_DISCONNECTED")).toBe(
    "PREVIEW_TRANSPORT_DISCONNECTED",
  );
  expect(diagnosticCodeFor("SOMETHING_UNKNOWN")).toBe("SOMETHING_UNKNOWN");
});
