import { expect, test } from "vitest";
import { foldLayoutForViewport } from "./viewport-fold";

test("a Surface Duo dual-screen viewport has a vertical fold, and rotated a horizontal one", () => {
  expect(foldLayoutForViewport({ mode: "fixed", width: 1114, height: 720 })?.orientation).toBe(
    "vertical",
  );
  expect(foldLayoutForViewport({ mode: "fixed", width: 720, height: 1114 })?.orientation).toBe(
    "horizontal",
  );
});

test("iPhone Duo inner splits at its centre", () => {
  const layout = foldLayoutForViewport({ mode: "fixed", width: 890, height: 626 });
  expect(layout?.displayFeature).toEqual({ orientation: "vertical", offset: 445, maskLength: 0 });
});

test("single-screen, custom and responsive viewports have no fold", () => {
  expect(foldLayoutForViewport({ mode: "fixed", width: 540, height: 720 })).toBeNull();
  expect(foldLayoutForViewport({ mode: "fixed", width: 1000, height: 700 })).toBeNull();
  expect(foldLayoutForViewport({ mode: "responsive" })).toBeNull();
});
