import { describe, expect, it } from "vitest";
import { modelCatalogueLabel } from "./model-catalogue-label";

const t = ((key: string, values?: Record<string, string>) =>
  values?.date ? `${key}:${values.date}` : key) as never;
const NOW = Date.parse("2026-12-06T12:00:00Z");

describe("modelCatalogueLabel", () => {
  it("says nothing for a standard or unknown cost with no retirement", () => {
    expect(modelCatalogueLabel({}, NOW, t)).toBeNull();
    expect(modelCatalogueLabel({ costTier: "standard" }, NOW, t)).toBeNull();
  });

  it("names a lower or higher cost", () => {
    expect(modelCatalogueLabel({ costTier: "low" }, NOW, t)).toBe("modelCatalogue.costLow");
    expect(modelCatalogueLabel({ costTier: "high" }, NOW, t)).toBe("modelCatalogue.costHigh");
  });

  it("says when a model will retire and that one has", () => {
    expect(modelCatalogueLabel({ retiresAt: "2027-01-15T00:00:00Z" }, NOW, t)).toMatch(
      /^modelCatalogue\.retiresOn:/,
    );
    expect(modelCatalogueLabel({ retiresAt: "2026-11-01T00:00:00Z" }, NOW, t)).toBe(
      "modelCatalogue.retired",
    );
  });

  it("joins cost and retirement, and ignores an unreadable time", () => {
    expect(
      modelCatalogueLabel({ costTier: "high", retiresAt: "2026-11-01T00:00:00Z" }, NOW, t),
    ).toBe("modelCatalogue.costHigh · modelCatalogue.retired");
    expect(modelCatalogueLabel({ retiresAt: "soon" }, NOW, t)).toBeNull();
  });
});
