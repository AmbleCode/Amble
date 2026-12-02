import { expect, test } from "vitest";
import { renderLegacyOfficeLayout } from "./legacy-render";
import { richLegacyPpt, legacyU16, legacyU32 } from "./legacy-fixtures";
import { pptAnchor } from "./legacy-records";

test("uses current persist order/overrides and renders actual authored geometry/styles/pictures", async () => {
  const first = await renderLegacyOfficeLayout(richLegacyPpt(), "PPT", 0);
  const second = await renderLegacyOfficeLayout(richLegacyPpt(), "PPT", 1);
  expect(first.pages).toBe(2);
  expect(first.width).toBe(992);
  expect(first.body).toContain("Current B comes first");
  expect(first.body).not.toContain("Obsolete A");
  expect(second.body).toContain("Current styled A Ω");
  expect(second.body).not.toContain("Obsolete A");
  expect(first.body).toContain("left:96px;top:48px;width:672px;height:96px");
  expect(first.body).toContain("font-size:32pt");
  expect(first.body).toContain("color:#174a7a");
  expect(first.body).toContain("background-color:#33ccea");
  expect(first.body).toContain("data:image/png;base64,");
});
test("both compact and large PPT anchors read TOP,LEFT,RIGHT,BOTTOM in master units", () => {
  const expected = { x: 20, y: 10, width: 40, height: 20 };
  expect(pptAnchor(legacyU16(60, 120, 360, 180))).toEqual(expected);
  expect(pptAnchor(legacyU32(60, 120, 360, 180))).toEqual(expected);
  expect(() => pptAnchor(new Uint8Array(12))).toThrow();
  expect(() => pptAnchor(legacyU32(100, 120, 360, 50))).toThrow();
});
test.each([45, -30.5, 405])(
  "applies saved signed fixed-point rotation %s around the current shape center",
  async (rotation) => {
    const layout = await renderLegacyOfficeLayout(richLegacyPpt({ rotation }), "PPT", 0);
    expect(layout.body).toContain(
      `transform-origin:center center;transform:rotate(${rotation % 360}deg)`,
    );
    expect(layout.body).toContain("Current B comes first");
    expect(layout.body).not.toContain("Obsolete A");
  },
);
test("refuses PPT encryption tokens and cyclic user edits", async () => {
  await expect(
    renderLegacyOfficeLayout(richLegacyPpt({ encrypted: true }), "PPT", 0),
  ).rejects.toMatchObject({ code: "OFFICE_ENCRYPTED" });
  await expect(
    renderLegacyOfficeLayout(richLegacyPpt({ cycle: true }), "PPT", 0),
  ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
});
