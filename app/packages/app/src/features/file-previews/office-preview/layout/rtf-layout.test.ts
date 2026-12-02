import { expect, test } from "vitest";
import { strToU8 } from "fflate";
import { renderRtfLayout } from "./rtf-layout";
import { PNG_1X1 } from "./odf-fixtures";

test("keeps automatic RTF backgrounds transparent while preserving explicit black highlights", () => {
  const layout = renderRtfLayout(
    strToU8(
      String.raw`{\rtf1{\colortbl;\red0\green0\blue0;\red255\green255\blue255;}Default {\cf2\highlight1 White on black}\highlight0 Cleared\plain Reset}`,
    ),
  );
  const spans = [...layout.body.matchAll(/<span style="([^"]*)">([^<]*)<\/span>/g)];
  for (const label of ["Default", "Cleared", "Reset"])
    expect(spans.find((span) => span[2].includes(label))?.[1]).not.toContain("background:");
  const explicit = spans.find((span) => span[2].includes("White on black"))?.[1];
  expect(explicit).toContain("color:rgb(255,255,255)");
  expect(explicit).toContain("background:rgb(0,0,0)");
});

test("uses the declared default font initially and after plain while retaining paragraph alignment", () => {
  const layout = renderRtfLayout(
    strToU8(
      String.raw`{\rtf1\ansi\deff1{\fonttbl{\f0 Times New Roman;}{\f1 Arial;}}\qc Initial\f0\b Explicit\plain Reset}`,
    ),
  );
  const spans = [...layout.body.matchAll(/<span style="([^"]*)">([^<]*)<\/span>/g)];
  expect(spans.find((span) => span[2].includes("Initial"))?.[1]).toContain("Arial");
  expect(spans.find((span) => span[2].includes("Explicit"))?.[1]).toContain("Times New Roman");
  const reset = spans.find((span) => span[2].includes("Reset"))?.[1];
  expect(reset).toContain("Arial");
  expect(reset).not.toContain("font-weight:bold");
  expect(layout.body).toContain("text-align:center");
  expect(() => renderRtfLayout(strToU8(String.raw`{\rtf1\deff-1 invalid}`))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
});

test("renders saved RTF typography, color, alignment and manual pages rather than flattened paragraphs", () => {
  const layout = renderRtfLayout(
    strToU8(
      String.raw`{\rtf1\ansi{\fonttbl{\f0\fswiss Arial;}}{\colortbl;\red18\green52\blue86;}\paperw12240\paperh15840\margl720\f0\fs48\qc\cf1 Title\par\ql\fs24 Normal {\b bold} {\i italic}\par\page Second page}`,
    ),
  );
  expect(layout.pages).toBe(2);
  expect(layout.body).toContain("font-family:&#39;Arial&#39;");
  expect(layout.body).toContain("font-size:24pt");
  expect(layout.body).toContain("color:rgb(18,52,86)");
  expect(layout.body).toContain("text-align:center");
  expect(layout.body).toContain("font-weight:bold");
  expect(layout.body).toContain("font-style:italic");
  expect(layout.body).toContain("Second page");
  expect(layout.body).toContain("width:816px");
});
test("loads complete bounded RTF PNG bytes and refuses contradictory declared image types", () => {
  const hex = Buffer.from(PNG_1X1).toString("hex");
  const layout = renderRtfLayout(
    strToU8(`{\\rtf1\\ansi Before {\\pict\\pngblip\\picwgoal960\\pichgoal720 ${hex}} After}`),
  );
  expect(layout.body).toContain(`data:image/png;base64,${Buffer.from(PNG_1X1).toString("base64")}`);
  expect(layout.body).toContain("width:64px;height:48px");
  expect(() => renderRtfLayout(strToU8(`{\\rtf1{\\pict\\jpegblip ${hex}}}`))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
});
test("keeps field results inert, Unicode fallback correct, and opaque objects omitted", () => {
  const layout = renderRtfLayout(
    strToU8(
      String.raw`{\rtf1\ansi\uc1 Greek \u945? {\field{\*\fldinst INCLUDEPICTURE "https://example.invalid/pixel"}{\fldrslt Safe result}}{\object hidden-object} <script>literal text</script>}`,
    ),
  );
  expect(layout.body.replace(/<[^>]*>/g, "")).toContain("Greek α");
  expect(layout.body).toContain("Safe result");
  expect(layout.body).not.toContain("example.invalid");
  expect(layout.body).not.toContain("hidden-object");
  expect(layout.body).not.toContain("<script>");
  expect(layout.partial).toBeGreaterThan(0);
});
test("denies malformed groups, excessive glyph sizes and oversized inputs before rendering", () => {
  expect(() => renderRtfLayout(strToU8("{\\rtf1 broken"))).toThrow();
  expect(() => renderRtfLayout(strToU8("{\\rtf1\\fs200000 huge}"))).toThrowError(
    expect.objectContaining({ code: "OFFICE_LIMIT" }),
  );
  expect(() => renderRtfLayout(new Uint8Array(16 * 1024 * 1024 + 1))).toThrowError(
    expect.objectContaining({ code: "OFFICE_LIMIT" }),
  );
});
