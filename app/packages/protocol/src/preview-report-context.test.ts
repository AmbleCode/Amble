import { expect, test } from "vitest";
import { z } from "zod";
import { PreviewReportContextSchema } from "./preview-report-context.js";

const context = {
  version: 1,
  previewSession: "a".repeat(32),
  observedAt: 1234,
  build: { state: "unknown" },
};
test("passive preview context carries no process or build revision claim", () => {
  expect(PreviewReportContextSchema.parse(context)).toEqual(context);
  // An existing non-strict status reader ignores the additive field.
  expect(
    z.object({ active: z.literal(true) }).parse({ active: true, reportContext: context }),
  ).toEqual({ active: true });
});
test.each([
  { ...context, version: 2 },
  { ...context, previewSession: "secret-token-or-url" },
  { ...context, observedAt: -1 },
  { ...context, observedAt: 8_640_000_000_000_001 },
  { ...context, token: "private" },
  { ...context, runtimeId: "terminal" },
  { ...context, build: { state: "known", revision: "invented" } },
  { ...context, build: { state: "unknown", revision: "invented" } },
])("refuses malformed or authority-bearing context %#", (input) => {
  expect(PreviewReportContextSchema.safeParse(input).success).toBe(false);
});
