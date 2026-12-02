import { expect, test } from "vitest";
import { openEbook, readEbookChapter, EBOOK_LIMITS } from "./model";
import { ebookFixture } from "./fixtures";
test("reads real container/package metadata and EPUB spine order", async () => {
  const book = await openEbook(ebookFixture());
  expect(book.title).toBe("The quiet library");
  expect(book.author).toBe("Amble Reader");
  expect(book.chapters.map((c) => c.path)).toEqual(["OPS/first.xhtml", "OPS/second.xhtml"]);
  const first = await book.chapters[0].read();
  expect(first[0]).toEqual({ kind: "heading", text: "A quiet beginning" });
  expect(first.map((b) => b.text).join(" ")).toContain("emphasis & room");
  expect(first.map((b) => b.text).join(" ")).not.toMatch(/run\(\)|hidden|evil/);
  expect(first.filter((b) => b.kind === "list")).toHaveLength(2);
});
test("never renders active HTML, external resources, inline CSS or scripts", async () => {
  const blocks = await readEbookChapter(
    '<html><head><style>evil</style></head><body><script>evil()</script><iframe src="https://evil.test">evil</iframe><svg><text>evil</text></svg><p onclick="evil()" style="background:url(https://evil.test)">Safe <a href="javascript:evil()">label</a></p><img src="https://evil.test/pixel"/></body></html>',
  );
  expect(blocks).toEqual([{ kind: "paragraph", text: "Safe label" }]);
});
test("rejects encryption declarations, missing members and wrong mimetype", async () => {
  await expect(
    openEbook(ebookFixture({ "META-INF/encryption.xml": "<encryption/>" })),
  ).rejects.toMatchObject({ code: "EPUB_ENCRYPTED" });
  await expect(openEbook(ebookFixture({ mimetype: "not epub" }))).rejects.toMatchObject({
    code: "EPUB_MIMETYPE",
  });
  await expect(
    openEbook(
      ebookFixture({
        "META-INF/container.xml":
          '<container><rootfile full-path="missing.opf" media-type="application/oebps-package+xml"/></container>',
      }),
    ),
  ).rejects.toMatchObject({ code: "EPUB_MEMBER_MISSING" });
});
test.each(["https://evil.test/book.opf", "../../outside.opf", "/root.opf"])(
  "rejects unsafe package path %s",
  async (path) => {
    await expect(
      openEbook(
        ebookFixture({
          "META-INF/container.xml": `<container><rootfile full-path="${path}" media-type="application/oebps-package+xml"/></container>`,
        }),
      ),
    ).rejects.toMatchObject({ code: "ARCHIVE_UNSAFE_PATH" });
  },
);
test("denies XML entities and chapter internal entity declarations", async () => {
  await expect(
    openEbook(
      ebookFixture({
        "META-INF/container.xml":
          '<!DOCTYPE container [<!ENTITY x SYSTEM "file:///secret">]><container>&x;</container>',
      }),
    ),
  ).rejects.toMatchObject({ code: "EPUB_XML_ENTITY" });
  await expect(
    readEbookChapter('<!DOCTYPE html [<!ENTITY x SYSTEM "https://evil.test">]><p>&x;</p>'),
  ).rejects.toMatchObject({ code: "EPUB_XML_ENTITY" });
});
test("rejects malformed and mismatched package XML instead of repairing it silently", async () => {
  await expect(
    openEbook(
      ebookFixture({
        "META-INF/container.xml":
          '<container><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml">',
      }),
    ),
  ).rejects.toMatchObject({ code: "EPUB_XML_INVALID" });
  await expect(
    openEbook(ebookFixture({ "META-INF/container.xml": "<container><rootfiles></container>" })),
  ).rejects.toMatchObject({ code: "EPUB_XML_INVALID" });
});
test("bounds chapter text and nesting and rejects image-only chapters honestly", async () => {
  await expect(
    readEbookChapter(`<p>${"x".repeat(EBOOK_LIMITS.text + 1)}</p>`),
  ).rejects.toMatchObject({ code: "EPUB_TEXT_LIMIT" });
  await expect(
    readEbookChapter("<div>".repeat(150) + "hello" + "</div>".repeat(150)),
  ).rejects.toMatchObject({ code: "EPUB_CHAPTER_STRUCTURE" });
  await expect(
    readEbookChapter('<html><body><img src="cover.png"/></body></html>'),
  ).rejects.toMatchObject({ code: "EPUB_EMPTY_CHAPTER" });
});
test("denies remote, encoded traversal and unsupported spine content", async () => {
  for (const href of [
    "https://evil.test/chapter.xhtml",
    "../../../outside.xhtml",
    "%2froot.xhtml",
    "file:%2fsecret",
  ]) {
    const opf = `<package><metadata/><manifest><item id="a" href="${href}" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>`;
    await expect(openEbook(ebookFixture({ "OPS/book.opf": opf }))).rejects.toBeInstanceOf(Error);
  }
  await expect(
    openEbook(
      ebookFixture({
        "OPS/book.opf":
          '<package><metadata/><manifest><item id="a" href="a.svg" media-type="image/png"/></manifest><spine><itemref idref="a"/></spine></package>',
      }),
    ),
  ).rejects.toMatchObject({ code: "EPUB_CHAPTER_TYPE" });
});

const opf = (metadata: string, manifest: string, spine: string) =>
  `<package version="3.0" unique-identifier="uid"><metadata><dc:identifier id="uid" xmlns:dc="urn:dc"> urn:uuid:1234 </dc:identifier>${metadata}</metadata><manifest>${manifest}</manifest><spine>${spine}</spine></package>`;
const xhtml = '<item id="c" href="c.xhtml" media-type="application/xhtml+xml"/>';

test("exposes only manifest members, with media types and the unique identifier", async () => {
  const book = await openEbook(
    ebookFixture({
      "OPS/book.opf": opf(
        "",
        `${xhtml}<item id="i" href="img/a.png" media-type="image/PNG"/><item id="x" href="https://evil.test/a.png" media-type="image/png"/>`,
        '<itemref idref="c"/>',
      ),
      "OPS/c.xhtml": "<html><body><p>c</p></body></html>",
      "OPS/img/a.png": new Uint8Array([1, 2, 3]),
      "OPS/img/unlisted.png": new Uint8Array([9]),
    }),
  );
  const { publication } = book;
  expect(publication.identifier).toBe("urn:uuid:1234");
  const image = publication.resource("OPS/img/a.png");
  expect(image).toMatchObject({ mediaType: "image/png", size: 3 });
  expect(Array.from(await image!.read())).toEqual([1, 2, 3]);
  expect(publication.resource("OPS/img/unlisted.png")).toBeUndefined();
  expect(publication.resolve("OPS/c.xhtml", "img/a.png")).toBe("OPS/img/a.png");
  expect(publication.resolve("OPS/c.xhtml", "https://evil.test/a.png")).toBeUndefined();
  expect(publication.resolve("OPS/c.xhtml", "../../../outside.png")).toBeUndefined();
});

test("reads publication and per-item rendition, and an SVG spine document", async () => {
  const book = await openEbook(
    ebookFixture({
      "OPS/book.opf": opf(
        '<meta property="rendition:layout">pre-paginated</meta>',
        `${xhtml}<item id="s" href="s.svg" media-type="image/svg+xml"/>`,
        '<itemref idref="c"/><itemref idref="s" properties="rendition:layout-reflowable"/>',
      ),
      "OPS/c.xhtml": "<html><body><p>c</p></body></html>",
      "OPS/s.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  );
  expect(book.publication.rendition).toBe("pre-paginated");
  expect(book.chapters.map((c) => [c.mediaType, c.rendition])).toEqual([
    ["application/xhtml+xml", "pre-paginated"],
    ["image/svg+xml", "reflowable"],
  ]);
  expect(await book.chapters[1].source()).toContain("<svg");
  await expect(book.chapters[1].read()).rejects.toMatchObject({ code: "EPUB_EMPTY_CHAPTER" });
});

test("allows font obfuscation but still refuses any other encryption", async () => {
  const enc = (algorithm: string) =>
    `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/><enc:CipherData><enc:CipherReference URI="OPS/f.otf"/></enc:CipherData></enc:EncryptedData></encryption>`;
  const files = (algorithm: string) =>
    ebookFixture({
      "META-INF/encryption.xml": enc(algorithm),
      "OPS/book.opf": opf(
        "",
        `${xhtml}<item id="f" href="f.otf" media-type="font/otf"/>`,
        '<itemref idref="c"/>',
      ),
      "OPS/c.xhtml": "<html><body><p>c</p></body></html>",
      "OPS/f.otf": new Uint8Array(8),
    });
  const book = await openEbook(files("http://www.idpf.org/2008/embedding"));
  expect(book.publication.resource("OPS/f.otf")?.obfuscation).toBe("idpf");
  const adobe = await openEbook(files("http://ns.adobe.com/pdf/enc#RC"));
  expect(adobe.publication.resource("OPS/f.otf")?.obfuscation).toBe("adobe");
  await expect(
    openEbook(files("http://www.w3.org/2001/04/xmlenc#aes128-cbc")),
  ).rejects.toMatchObject({
    code: "EPUB_ENCRYPTED",
  });
});
