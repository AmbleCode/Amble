import { expect, it } from "vitest";
import { withoutBuiltInFeatures } from "./built-in-features";

it("leaves Generative UI out of the installed plugin list", () => {
  expect(withoutBuiltInFeatures([{ id: "genui" }, { id: "github-panel" }])).toEqual([
    { id: "github-panel" },
  ]);
});
