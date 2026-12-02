import { strToU8, zipSync } from "fflate";
export function ebookFixture(overrides: Record<string, string | Uint8Array> = {}): Uint8Array {
  const files: Record<string, string | Uint8Array> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    "OPS/book.opf":
      '<package version="3.0"><metadata><dc:title xmlns:dc="urn:dc">The quiet library</dc:title><dc:creator xmlns:dc="urn:dc">Amble Reader</dc:creator></metadata><manifest><item id="second" href="second.xhtml" media-type="application/xhtml+xml"/><item id="first" href="first.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="first"/><itemref idref="second"/></spine></package>',
    "OPS/first.xhtml":
      '<html><head><title>hidden</title><script>run()</script></head><body><h1>A quiet beginning</h1><p>A readable paragraph with <strong>emphasis</strong> &amp; room to breathe.</p><ul><li>One useful idea</li><li>Another useful idea</li></ul><img src="https://evil.test/pixel"/><a href="javascript:run()">An inert link label</a></body></html>',
    "OPS/second.xhtml":
      "<html><body><h1>A second chapter</h1><p>Chapter order follows the spine, not ZIP member or manifest order.</p></body></html>",
    ...overrides,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, data]) => [
        name,
        typeof data === "string" ? strToU8(data) : data,
      ]),
    ),
  );
}
