import { expect, test } from "vitest";
import { extensionDemoResources } from "./resources/extension-demo";

test("every supported locale supplies demo copy with the same interpolation fields", () => {
  const english = extensionDemoResources.en;
  expect(Object.keys(extensionDemoResources)).toHaveLength(10);
  for (const resource of Object.values(extensionDemoResources)) {
    expect(Object.keys(resource)).toEqual(Object.keys(english));
    for (const key of Object.keys(english) as (keyof typeof english)[]) {
      expect(resource[key].trim().length).toBeGreaterThan(0);
      expect(resource[key].match(/\{\{\w+\}\}/gu)?.sort()).toEqual(
        english[key].match(/\{\{\w+\}\}/gu)?.sort(),
      );
      expect(resource[key]).not.toContain("?");
    }
  }
});
