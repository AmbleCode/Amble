import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import { appleArchive } from "./archive.js";
import { decodeAppleDocument } from "./model.js";

const pages = readFileSync(
  new URL(
    "../../../app/src/features/file-previews/apple-preview/fixtures/simple.pages",
    import.meta.url,
  ),
);

describe("Apple document text that cannot be read", () => {
  const unreadable = new Uint8Array([9, 0, 0, 0]);

  it("shows the saved picture instead of failing", () => {
    const picture = appleArchive(pages).get("preview.jpg")!;
    const document = zipSync({ "Index/Document.iwa": unreadable, "preview.jpg": picture });
    expect(decodeAppleDocument(document, "newer.pages").kind).toBe("image");
  });

  it("still reports the failure when there is no picture", () => {
    const document = zipSync({ "Index/Document.iwa": unreadable });
    expect(() => decodeAppleDocument(document, "newer.pages")).toThrow("APPLE_UNSUPPORTED");
  });
});
