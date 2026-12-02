import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gzipSync, strToU8, zipSync } from "fflate";
import { decodeAppleDocument } from "./model";
import { APPLE_MAX_BYTES, isAppleDocumentFilePath } from "./errors";
import { iwaText } from "./iwa";
import { appleArchive } from "./archive";
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
describe("Apple document decoding", () => {
  it.each(["simple.pages", "simple.key"])("reads typed text from real %s", (name) => {
    const result = decodeAppleDocument(fixture(name), name);
    expect(result.kind).toBe("text");
    if (result.kind === "text") {
      expect(result.source).toBe("iwa");
      const text = result.paragraphs.join("\n");
      expect(text).toContain(name.endsWith("pages") ? "hello pages" : "hello keynote");
      expect(text).toContain(
        name.endsWith("pages") ? "second paragraph with some words" : "second slide",
      );
    }
  });
  it("returns original embedded PDF bytes for the established PDF reader", () => {
    const pdf = strToU8("%PDF-1.7\npreview");
    expect(decodeAppleDocument(zipSync({ "QuickLook/Preview.pdf": pdf }), "report.pages")).toEqual({
      kind: "pdf",
      bytes: pdf,
      fidelity: "embedded-preview",
    });
  });
  it.each([false, true])(
    "reads legacy paragraphs with gzip=%s and leaves scripts inert",
    (compressed) => {
      const xml = strToU8(
        '<?xml version="1.0"?><sl:document xmlns:sl="urn:sl" xmlns:sf="urn:sf"><sf:p>Hello &amp; <sf:span>世界</sf:span><sf:br/>second line<script>ignored</script></sf:p><sf:p>&lt;script&gt;literal&lt;/script&gt;</sf:p></sl:document>',
      );
      const result = decodeAppleDocument(
        zipSync({ [compressed ? "index.xml.gz" : "index.xml"]: compressed ? gzipSync(xml) : xml }),
        "old.pages",
      );
      expect(result).toMatchObject({
        kind: "text",
        source: "legacy-xml",
        paragraphs: ["Hello & 世界\nsecond line", "<script>literal</script>"],
      });
    },
  );
  it("rejects unknown formats, malformed XML, entities, unsafe members and oversized data", () => {
    expect(isAppleDocumentFilePath("a.NUMBERS")).toBe(false);
    expect(isAppleDocumentFilePath("a.KEY")).toBe(true);
    expect(() => decodeAppleDocument(new Uint8Array(APPLE_MAX_BYTES + 1), "x.pages")).toThrow(
      "APPLE_TOO_LARGE",
    );
    for (const xml of [
      "<!DOCTYPE x [<!ENTITY a SYSTEM 'https://host/secret'>]><x>&a;</x>",
      "<x><sf:p>broken</x>",
      "<x><sf:p>&unknown;</sf:p></x>",
    ]) {
      expect(() => decodeAppleDocument(zipSync({ "index.xml": strToU8(xml) }), "x.pages")).toThrow(
        "APPLE_LOAD_FAILED",
      );
    }
    expect(() =>
      decodeAppleDocument(zipSync({ "../../index.xml": strToU8("<x/>") }), "x.pages"),
    ).toThrow("APPLE_LOAD_FAILED");
    expect(() =>
      decodeAppleDocument(
        zipSync({ "Index/Document.iwa": new Uint8Array([0, 1, 0, 0, 127]) }),
        "x.pages",
      ),
    ).toThrow("APPLE_LOAD_FAILED");
    expect(() =>
      decodeAppleDocument(
        zipSync({ "Metadata/Properties.plist": strToU8("metadata only") }),
        "x.pages",
      ),
    ).toThrow("APPLE_UNSUPPORTED");
  });
  it("bounds Snappy expansion before allocation and rejects invalid copies", () => {
    expect(() =>
      iwaText(
        new Map([["Index/Document.iwa", new Uint8Array([0, 5, 0, 0, 255, 255, 255, 255, 7])]]),
      ),
    ).toThrow("APPLE_TOO_LARGE");
    expect(() =>
      iwaText(new Map([["Index/Document.iwa", new Uint8Array([0, 3, 0, 0, 4, 1, 0])]])),
    ).toThrow("APPLE_LOAD_FAILED");
  });
  it("shows a real saved thumbnail honestly when text is unavailable", () => {
    const entries = appleArchive(fixture("simple.pages"));
    const thumbnail = entries.get("preview.jpg")!;
    expect(thumbnail).toBeDefined();
    const result = decodeAppleDocument(zipSync({ "preview.jpg": thumbnail }), "thumbnail.pages");
    expect(result).toMatchObject({ kind: "image", mime: "image/jpeg", fidelity: "thumbnail" });
    if (result.kind === "image") expect(result.width * result.height).toBeGreaterThan(1);
  });
  it("rejects encrypted containers, mismatched headers and corrupt checksums", () => {
    const encrypted = zipSync({ "index.xml": strToU8("<x/>") }, { level: 0 });
    const view = new DataView(encrypted.buffer);
    view.setUint16(6, 1, true);
    for (let offset = 0; offset < encrypted.length - 46; offset++) {
      if (view.getUint32(offset, true) === 0x02014b50) view.setUint16(offset + 8, 1, true);
    }
    expect(() => decodeAppleDocument(encrypted, "protected.pages")).toThrow("APPLE_ENCRYPTED");
    const corrupt = zipSync({ "index.xml": strToU8("<x/>") }, { level: 0 });
    corrupt[30 + "index.xml".length] ^= 1;
    expect(() => decodeAppleDocument(corrupt, "corrupt.pages")).toThrow("APPLE_LOAD_FAILED");
    const mismatch = zipSync({ "index.xml": strToU8("<x/>") });
    mismatch[30] ^= 1;
    expect(() => decodeAppleDocument(mismatch, "mismatch.pages")).toThrow("APPLE_LOAD_FAILED");
    expect(() =>
      decodeAppleDocument(zipSync({ ".iwpv2": strToU8("encrypted") }), "protected.key"),
    ).toThrow("APPLE_ENCRYPTED");
  });
  it("checks CRC of legacy gzip rather than showing corrupted text", () => {
    const gzip = gzipSync(strToU8("<x><sf:p>Hello</sf:p></x>"));
    gzip[gzip.length - 8] ^= 1;
    expect(() => decodeAppleDocument(zipSync({ "index.xml.gz": gzip }), "old.pages")).toThrow(
      "APPLE_LOAD_FAILED",
    );
  });
  it("rejects duplicate and over-count archive members", () => {
    const duplicate = zipSync({ a: new Uint8Array(), b: new Uint8Array() }, { level: 0 });
    const view = new DataView(duplicate.buffer);
    for (let offset = 0; offset < duplicate.length - 4; offset++) {
      const signature = view.getUint32(offset, true);
      if (signature === 0x04034b50 && duplicate[offset + 30] === 98) duplicate[offset + 30] = 97;
      if (signature === 0x02014b50 && duplicate[offset + 46] === 98) duplicate[offset + 46] = 97;
    }
    expect(() => decodeAppleDocument(duplicate, "duplicate.pages")).toThrow("APPLE_LOAD_FAILED");
    const members = Object.fromEntries(
      Array.from({ length: 2001 }, (_, index) => [`entry${index}`, new Uint8Array()]),
    );
    expect(() => decodeAppleDocument(zipSync(members), "many.pages")).toThrow("APPLE_TOO_LARGE");
  });
  it("reads real IWA inside Index.zip with the same safety budget", () => {
    const original = appleArchive(fixture("simple.pages"));
    const members = Object.fromEntries(
      [...original]
        .filter(([name]) => name.endsWith(".iwa"))
        .map(([name, bytes]) => [name.slice("Index/".length), bytes]),
    );
    const nested = zipSync({ "Index.zip": zipSync(members) });
    const result = decodeAppleDocument(nested, "nested.pages");
    expect(result.kind).toBe("text");
    if (result.kind === "text") expect(result.paragraphs.join("\n")).toContain("hello pages");
    expect(() =>
      decodeAppleDocument(
        zipSync({ "Index.zip": zipSync({ "../../Document.iwa": new Uint8Array() }) }),
        "unsafe.pages",
      ),
    ).toThrow("APPLE_LOAD_FAILED");
  });
});
