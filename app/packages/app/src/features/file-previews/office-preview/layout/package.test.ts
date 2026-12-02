import { expect, test } from "vitest";
import { strToU8, zipSync } from "fflate";
import { prepareLayoutFiles, prepareLayoutPackage } from "./package";
import { officeZipDirectory } from "../package-directory";
import { PNG_1X1, pngWithSize } from "./odf-fixtures";
import { rasterPixels } from "./image-budget";

const zip = (files: Record<string, string | Uint8Array>) =>
  zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, bytes]) => [
        name,
        typeof bytes === "string" ? strToU8(bytes) : bytes,
      ]),
    ),
  );
test("preserves complete local picture bytes and hands renderers stored bounded parts", async () => {
  const input = zip({
    "word/document.xml": '<w:document xmlns:w="word"><w:body/></w:document>',
    "word/media/photo.png": PNG_1X1,
  });
  const output = await prepareLayoutPackage(input);
  expect(officeZipDirectory(output).every((entry) => entry.method === 0)).toBe(true);
  expect((await prepareLayoutFiles(input)).get("word/media/photo.png")).toEqual(PNG_1X1);
});
test("removes external and escaping resource schemes across relationship namespace aliases", async () => {
  const input = zip({
    "word/_rels/document.xml.rels":
      '<r:Relationships xmlns:r="rels"><r:Relationship Id="image" Target="media/photo.png"/><r:Relationship Id="external" TargetMode="External" Target="https://example.invalid/a"/><r:Relationship Id="scheme" Target="file:///secret"/></r:Relationships>',
  });
  const files = await prepareLayoutFiles(input);
  const text = new TextDecoder().decode(files.get("word/_rels/document.xml.rels"));
  expect(text).toContain('Id="image"');
  expect(text).not.toContain("external");
  expect(text).not.toContain("scheme");
});
test("validates additional styles XML before a third-party renderer can parse it", async () => {
  await expect(
    prepareLayoutPackage(
      zip({
        "word/styles.xml": '<!DOCTYPE x [<!ENTITY leak SYSTEM "file:///secret">]><x>&leak;</x>',
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
});
test("admits XML by relationship role even when a consumed style part uses a binary suffix", async () => {
  await expect(
    prepareLayoutPackage(
      zip({
        "word/_rels/document.xml.rels":
          '<Relationships><Relationship Id="style" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="style.bin"/></Relationships>',
        "word/style.bin":
          '<!DOCTYPE x [<!ENTITY secret SYSTEM "file:///secret">]><styles>&secret;</styles>',
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
});
test("guards vector data under an aliased filename and nested oversized raster", async () => {
  const huge = Buffer.from(pngWithSize(5000, 5000)).toString("base64");
  await expect(
    prepareLayoutPackage(
      zip({
        "[Content_Types].xml":
          '<Types><Override PartName="/word/picture.bin" ContentType="image/svg+xml"/></Types>',
        "word/picture.bin": `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><image href="data:image/png;base64,${huge}"/></svg>`,
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
});
test("does not forward active embedded objects or macros", async () => {
  const files = await prepareLayoutFiles(
    zip({
      "word/document.xml": "<document/>",
      "word/embeddings/object.bin": new Uint8Array([1]),
      "word/vbaProject.bin": new Uint8Array([2]),
      "word/activeX/control.bin": new Uint8Array([3]),
    }),
  );
  expect([...files.keys()]).toEqual(["word/document.xml"]);
});
test("denies oversized and aggregate raster decoding before renderer image loading", async () => {
  expect(() => rasterPixels(pngWithSize(5000, 5000))).toThrow();
  await expect(
    prepareLayoutPackage(
      zip({
        "Pictures/a.png": pngWithSize(4000, 4000),
        "Pictures/b.png": pngWithSize(4000, 4000),
        "Pictures/c.png": PNG_1X1,
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
});
test("counts raster assets even when their package path is not a media directory", async () => {
  await expect(
    prepareLayoutPackage(zip({ "resource/odd.dat": pngWithSize(12001, 1) })),
  ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
});
test("rewrites packaged vector images without external references or executable foreign documents", async () => {
  const files = await prepareLayoutFiles(
    zip({
      "word/media/vector.svg":
        '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="#123456"/><script>bad()</script><foreignObject><iframe src="https://example.invalid"/></foreignObject><image href="https://example.invalid/pixel"/><use href="#shape"/></svg>',
    }),
  );
  const svg = new TextDecoder().decode(files.get("word/media/vector.svg"));
  expect(svg).toContain('fill="#123456"');
  expect(svg).not.toContain("script");
  expect(svg).not.toContain("foreignObject");
  expect(svg).not.toContain("example.invalid");
});
test("rejects MIME/signature and XML/image relationship conflicts before decoder import", async () => {
  await expect(
    prepareLayoutFiles(
      zip({
        "[Content_Types].xml":
          '<Types><Override PartName="/word/picture.bin" ContentType="image/jpeg"/></Types>',
        "word/picture.bin": PNG_1X1,
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
  await expect(
    prepareLayoutFiles(
      zip({
        "word/_rels/document.xml.rels":
          '<Relationships><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="alias.dat"/></Relationships>',
        "word/alias.dat": '<svg xmlns="http://www.w3.org/2000/svg"/>',
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
  await expect(
    prepareLayoutFiles(
      zip({
        "word/_rels/document.xml.rels":
          '<Relationships><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="alias.dat"/></Relationships>',
        "word/alias.dat": "<styles/>",
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_UNSUPPORTED" });
});
test("preserves a declared SVG alias after sanitization and denies nested MIME spoofing", async () => {
  const types = '<Types><Override PartName="/word/alias.png" ContentType="image/svg+xml"/></Types>';
  const files = await prepareLayoutFiles(
    zip({
      "[Content_Types].xml": types,
      "word/alias.png":
        '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
    }),
  );
  expect(new TextDecoder().decode(files.get("word/alias.png"))).toContain("<rect");
  await expect(
    prepareLayoutFiles(
      zip({
        "[Content_Types].xml": types,
        "word/alias.png": `<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/jpeg;base64,${Buffer.from(PNG_1X1).toString("base64")}"/></svg>`,
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
});
test("budgets SVG physical units and refuses ambiguous viewport syntax", async () => {
  const files = await prepareLayoutFiles(
    zip({ "picture.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="1in" height="1in"/>' }),
  );
  expect(new TextDecoder().decode(files.get("picture.svg"))).toContain('width="96"');
  await expect(
    prepareLayoutFiles(
      zip({
        "picture.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="10000cm" height="1cm"/>',
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
  await expect(
    prepareLayoutFiles(
      zip({
        "picture.svg":
          '<svg xmlns="http://www.w3.org/2000/svg" width="calc(1px + 1in)" height="20"/>',
      }),
    ),
  ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
});
test("reserves vector area in the same aggregate as raster and embedded raster resources", async () => {
  const vector =
    '<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="4000"><rect width="1" height="1"/></svg>';
  await expect(
    prepareLayoutFiles(zip({ "a.svg": vector, "b.svg": vector })),
  ).resolves.toBeInstanceOf(Map);
  await expect(
    prepareLayoutFiles(zip({ "a.svg": vector, "b.svg": vector, "c.svg": vector })),
  ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
  await expect(
    prepareLayoutFiles(zip({ "a.svg": vector, "b.svg": vector, "c.png": PNG_1X1 })),
  ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
});
