import { readAppleImage } from "./image.js";
import { appleArchive } from "./archive.js";
import { APPLE_MAX_BYTES, ApplePreviewError, isAppleDocumentFilePath } from "./errors.js";
import { iwaText } from "./iwa.js";
import { legacyText } from "./legacy.js";

export type AppleDocument =
  | { kind: "pdf"; bytes: Uint8Array; fidelity: "embedded-preview" }
  | {
      kind: "image";
      bytes: Uint8Array;
      mime: "image/png" | "image/jpeg";
      width: number;
      height: number;
      fidelity: "thumbnail";
    }
  | { kind: "text"; paragraphs: string[]; fidelity: "text-only"; source: "legacy-xml" | "iwa" };

export function decodeAppleDocument(bytes: Uint8Array, fileName: string): AppleDocument {
  if (bytes.length > APPLE_MAX_BYTES) throw new ApplePreviewError("APPLE_TOO_LARGE");
  if (!isAppleDocumentFilePath(fileName)) throw new ApplePreviewError("APPLE_UNSUPPORTED");
  try {
    const budget = { expanded: 0, members: 0 };
    const entries = appleArchive(bytes, budget);
    if ([...entries.keys()].some((name) => /(?:^|\/)(?:encryption|password)|\.iwpv2$/i.test(name)))
      throw new ApplePreviewError("APPLE_ENCRYPTED");
    const pdf = entries.get("QuickLook/Preview.pdf");
    if (pdf) {
      if (new TextDecoder().decode(pdf.subarray(0, 5)) !== "%PDF-")
        throw new ApplePreviewError("APPLE_LOAD_FAILED");
      return { kind: "pdf", bytes: pdf, fidelity: "embedded-preview" };
    }
    const inner = entries.get("Index.zip");
    if (inner) {
      for (const [name, data] of appleArchive(inner, budget)) {
        const target = name.startsWith("Index/") ? name : `Index/${name}`;
        if (entries.has(target)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
        entries.set(target, data);
      }
    }
    const legacyName = ["index.xml", "index.apxl", "index.xml.gz", "index.apxl.gz"].find((name) =>
      entries.has(name),
    );
    let paragraphs: string[] = [];
    let textFailure: unknown;
    try {
      paragraphs = legacyName
        ? legacyText(entries.get(legacyName)!, legacyName.endsWith(".gz"), budget)
        : iwaText(entries, budget);
    } catch (error) {
      // A newer document version can defeat the text reader and still carry a picture of itself.
      textFailure = error;
    }
    if (paragraphs.length)
      return {
        kind: "text",
        paragraphs,
        fidelity: "text-only",
        source: legacyName ? "legacy-xml" : "iwa",
      };
    // A saved thumbnail is useful, but never described as all pages/slides.
    for (const name of [
      "preview.jpg",
      "preview.png",
      "QuickLook/Preview.jpg",
      "QuickLook/Thumbnail.jpg",
      "QuickLook/Thumbnail.png",
    ]) {
      const data = entries.get(name);
      if (data) {
        const result = readAppleImage(data);
        if (result) return result;
      }
    }
    throw textFailure ?? new ApplePreviewError("APPLE_UNSUPPORTED");
  } catch (error) {
    if (error instanceof ApplePreviewError) throw error;
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  }
}
