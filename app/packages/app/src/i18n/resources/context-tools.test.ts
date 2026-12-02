import { expect, test } from "vitest";
import { withContextTools } from "./context-tools";
import { LANGUAGE_OPTIONS } from "../locales";

test("context controls have localized labels and retain the existing memory resource", () => {
  for (const { value: locale } of LANGUAGE_OPTIONS) {
    if (locale === "system") continue;
    const result = withContextTools(
      { projectMemory: { load: "retained" }, unrelated: "retained" },
      locale,
    );
    expect(result.projectMemory).toMatchObject({ load: "retained" });
    expect(result.unrelated).toBe("retained");
    expect(result.contextInspector.open).toBeTruthy();
    expect(result.automationRecipes.use).toBeTruthy();
    expect(result.projectMemory.capture.start).toBeTruthy();
  }
});
