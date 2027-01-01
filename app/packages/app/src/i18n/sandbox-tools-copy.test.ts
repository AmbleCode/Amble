import { expect, it } from "vitest";
import { sandboxToolsResources } from "./resources/sandbox-tools";

it("keeps the sandboxed agent tools explanation short and says what is not contained", () => {
  const { hint, covered } = sandboxToolsResources.en;
  expect(hint.length).toBeLessThanOrEqual(90);
  expect(covered.length).toBeLessThanOrEqual(90);
  expect(covered).toContain("Not contained");
});
