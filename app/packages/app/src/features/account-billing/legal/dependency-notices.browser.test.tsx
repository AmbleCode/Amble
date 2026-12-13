import { expect, test } from "vitest";
import { loadLegalDocumentText } from "./load-text";

test("browser loads updated dependency notices through the feature loader", async () => {
  const text = await loadLegalDocumentText("third-party-notices.generated.txt");
  expect(text).toMatch(/fastlane@\d+\.\d+\.\d+/);
  expect(text).toContain("fast-copy@4.3.4");
  expect(text).toContain("p-limit@7.3.0");
  expect(text).toContain("p-throttle@8.1.0");
  expect(text).toContain("MIT");
  expect(text).toContain("BSD");
});
