import { expect, test } from "vitest";
import { renderLegacyOfficeLayout } from "./legacy-render";
import { richLegacyDoc, richLegacyDocStreams, legacyOle } from "./legacy-fixtures";

test("renders typed Word FIB/FKP paragraph/font/color/page properties and a referenced PNG", async () => {
  const layout = await renderLegacyOfficeLayout(richLegacyDoc(), "DOC", 0);
  expect(layout.pages).toBe(2);
  expect(layout.width).toBe(848);
  expect(layout.body).toContain("Legacy authored title");
  expect(layout.body).toContain("Second authored page");
  expect(layout.body).toContain("font-weight:700");
  expect(layout.body).toContain("font-size:24pt");
  expect(layout.body).toContain("Arial");
  expect(layout.body).toContain("color:#174a7a");
  expect(layout.body).toContain("text-align:center");
  expect(layout.body).toContain("margin-left:24px");
  expect(layout.body).toContain("data:image/png;base64,");
  expect(layout.body).toContain("width:96px;height:48px");
  expect(layout.partial).toBeGreaterThan(0); // Automatic authoring-app pagination is not fabricated.
});
test("hides directly marked Word text without changing its CP/FC formatting positions", async () => {
  const result = await renderLegacyOfficeLayout(richLegacyDoc({ hidden: true }), "DOC", 0);
  expect(result.body).toContain("Legacy authored title");
  expect(result.body).not.toContain("Styled body");
});
test("refuses encrypted Word, unpaired UTF and malformed FKP offsets", async () => {
  await expect(
    renderLegacyOfficeLayout(richLegacyDoc({ encrypted: true }), "DOC", 0),
  ).rejects.toMatchObject({ code: "OFFICE_ENCRYPTED" });
  await expect(
    renderLegacyOfficeLayout(richLegacyDoc({ invalidUtf: true }), "DOC", 0),
  ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
  const streams = richLegacyDocStreams();
  streams.WordDocument[1536 + 20] = 1;
  await expect(renderLegacyOfficeLayout(legacyOle(streams), "DOC", 0)).rejects.toMatchObject({
    code: "OFFICE_INVALID",
  });
});
