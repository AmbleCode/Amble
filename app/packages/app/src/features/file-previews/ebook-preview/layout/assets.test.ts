import { describe, expect, it } from "vitest";
import type { EbookPackage, EbookResource, FontObfuscation } from "../model";
import { openEbook } from "../model";
import { ebookFixture } from "../fixtures";
import { AssetBroker, AssetCache, sniffFont } from "./assets";
import { LAYOUT_LIMITS } from "./limits";
import { deobfuscateFont } from "./obfuscation";
import { renderSafeSvg } from "./guards";

const MiB = 1024 * 1024;
it("charges normalized SVG viewport area against the same chapter aggregate as rasters", async () => {
  const svg = new TextEncoder().encode(
    '<svg width="3000pt" height="4000px"><rect width="1" height="1"/></svg>',
  );
  const files = Object.fromEntries(
    ["a", "b", "c"].map((name) => [`${name}.svg`, { mediaType: "image/svg+xml", bytes: svg }]),
  );
  const broker = new AssetBroker(fakePackage(files), new AssetCache());
  for (const name of ["a", "b", "c"]) broker.want(`${name}.svg`, "image");
  await broker.prepare();
  expect(broker.get("a.svg", "image")).toContain("data:image/svg+xml");
  expect(broker.get("b.svg", "image")).toContain("data:image/svg+xml");
  expect(broker.get("c.svg", "image")).toBeUndefined();
  expect(broker.denied["image-limit"]).toBe(1);
});
const PNG_1X1 = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);
const padded = (bytes: Uint8Array, size: number) => {
  const out = new Uint8Array(size);
  out.set(bytes);
  return out;
};
/** A valid PNG carrying an ancillary chunk, so it is large but still ends exactly at IEND. */
const heavyPng = (size: number) => {
  const chunk = new Uint8Array(size);
  new DataView(chunk.buffer).setUint32(0, size - 12);
  chunk.set([0x74, 0x45, 0x58, 0x74], 4);
  const out = new Uint8Array(PNG_1X1.length + size);
  out.set(PNG_1X1.subarray(0, 33));
  out.set(chunk, 33);
  out.set(PNG_1X1.subarray(33), 33 + size);
  return out;
};
it("denies prepared SVG image URL expansion before retaining an oversized aggregate fragment", () => {
  const href = `data:image/png;base64,${Buffer.from(heavyPng(3 * MiB)).toString("base64")}`;
  const tree = {
    name: "root",
    attributes: {},
    text: "",
    children: [
      {
        name: "svg",
        attributes: { width: "1", height: "1" },
        text: "",
        children: Array.from({ length: 7 }, () => ({
          name: "image",
          attributes: { href, width: "1", height: "1" },
          children: [],
          text: "",
        })),
      },
    ],
  };
  expect(renderSafeSvg(tree)).toEqual({ ok: false, reason: "limit" });
});
const otf = (size = 64) => {
  const out = new Uint8Array(size);
  out.set([0x4f, 0x54, 0x54, 0x4f]);
  return out;
};

interface Entry {
  mediaType: string;
  bytes: Uint8Array;
  obfuscation?: FontObfuscation;
}
function fakePackage(files: Record<string, Entry>, reads: string[] = []): EbookPackage {
  const resources = new Map<string, EbookResource>(
    Object.entries(files).map(([path, entry]) => [
      path,
      {
        path,
        mediaType: entry.mediaType,
        size: entry.bytes.length,
        obfuscation: entry.obfuscation,
        read: async () => {
          reads.push(path);
          return entry.bytes;
        },
      },
    ]),
  );
  return {
    identifier: "urn:uuid:12345678-90ab-cdef-1234-567890abcdef",
    rendition: "reflowable",
    resource: (path) => resources.get(path),
    resolve: (base, href) => {
      if (/^[a-z][a-z\d+.-]*:|^\//i.test(href)) return undefined;
      const parts = base.split("/").slice(0, -1);
      for (const part of href.split("/")) {
        if (part === "..") parts.pop();
        else if (part && part !== ".") parts.push(part);
      }
      return parts.join("/");
    },
  };
}
async function admit(
  files: Record<string, Entry>,
  wants: Array<[string, "image" | "font" | "audio" | "video"]>,
  cache?: AssetCache,
  reads: string[] = [],
) {
  const broker = new AssetBroker(fakePackage(files, reads), cache);
  for (const [path, kind] of wants) broker.want(path, kind);
  await broker.prepare();
  return broker;
}

describe("AssetBroker: images", () => {
  it("embeds a manifest raster from its signature and nothing that is not in the manifest", async () => {
    const broker = await admit({ "OPS/a.png": { mediaType: "image/png", bytes: PNG_1X1 } }, [
      ["OPS/a.png", "image"],
      ["OPS/unlisted.png", "image"],
    ]);
    expect(broker.get("OPS/a.png", "image")).toMatch(/^data:image\/png;base64,/);
    expect(broker.get("OPS/unlisted.png", "image")).toBeUndefined();
    expect(broker.denied["image-missing"]).toBe(1);
  });

  it("uses the file's own signature, not its declared type or extension", async () => {
    const broker = await admit(
      {
        "OPS/fake.png": {
          mediaType: "image/png",
          bytes: new TextEncoder().encode("<html>not an image</html>"),
        },
        "OPS/style.png": { mediaType: "text/css", bytes: PNG_1X1 },
        "OPS/jpeg-as-png.png": {
          mediaType: "image/png",
          bytes: padded(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]), 40),
        },
      },
      [
        ["OPS/fake.png", "image"],
        ["OPS/style.png", "image"],
      ],
    );
    expect(broker.get("OPS/fake.png", "image")).toBeUndefined();
    expect(broker.get("OPS/style.png", "image")).toBeUndefined();
    expect(broker.denied["image-unsupported"]).toBe(1);
    expect(broker.denied["image-type"]).toBe(1);
  });

  it("refuses a member over the per-image limit without reading it", async () => {
    const reads: string[] = [];
    const broker = await admit(
      {
        "OPS/big.png": {
          mediaType: "image/png",
          bytes: padded(PNG_1X1, LAYOUT_LIMITS.images.member + 1),
        },
      },
      [["OPS/big.png", "image"]],
      undefined,
      reads,
    );
    expect(broker.get("OPS/big.png", "image")).toBeUndefined();
    expect(broker.denied["image-limit"]).toBe(1);
    expect(reads).toEqual([]);
  });

  it("stops at the image count and aggregate byte limits and reports each denial", async () => {
    const files: Record<string, Entry> = {};
    const wants: Array<[string, "image"]> = [];
    for (let i = 0; i < LAYOUT_LIMITS.images.count + 3; i++) {
      files[`OPS/i${i}.png`] = { mediaType: "image/png", bytes: PNG_1X1 };
      wants.push([`OPS/i${i}.png`, "image"]);
    }
    const counted = await admit(files, wants);
    expect(wants.filter(([path]) => counted.get(path, "image"))).toHaveLength(
      LAYOUT_LIMITS.images.count,
    );
    expect(counted.denied["image-limit"]).toBe(3);

    const heavy: Record<string, Entry> = {};
    for (let i = 0; i < 4; i++)
      heavy[`OPS/h${i}.png`] = { mediaType: "image/png", bytes: heavyPng(3 * MiB) };
    const bytes = await admit(
      heavy,
      Object.keys(heavy).map((p) => [p, "image"] as [string, "image"]),
    );
    expect(Object.keys(heavy).filter((p) => bytes.get(p, "image"))).toHaveLength(2);
    expect(bytes.denied["image-limit"]).toBe(2);
  });

  it("refuses images whose declared dimensions exceed the pixel bounds", async () => {
    const huge = new Uint8Array(PNG_1X1);
    new DataView(huge.buffer).setUint32(16, 30000);
    new DataView(huge.buffer).setUint32(20, 30000);
    const broker = await admit({ "OPS/huge.png": { mediaType: "image/png", bytes: huge } }, [
      ["OPS/huge.png", "image"],
    ]);
    expect(broker.get("OPS/huge.png", "image")).toBeUndefined();
    expect(Object.keys(broker.denied).some((k) => k.startsWith("image-"))).toBe(true);
  });
});

describe("AssetBroker: SVG files", () => {
  const svg = (body: string) =>
    new TextEncoder().encode(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10">${body}</svg>`,
    );
  const decode = (url: string | undefined) =>
    Buffer.from((url ?? "").slice((url ?? "").indexOf(",") + 1), "base64").toString("utf8");

  it("reduces an SVG to the safe subset and embeds its package raster", async () => {
    const broker = await admit(
      {
        "OPS/v.svg": {
          mediaType: "image/svg+xml",
          bytes: svg(
            '<script>alert(1)</script><rect onclick="x()" width="5" height="5"/><image xlink:href="a.png" width="2" height="2"/><image xlink:href="https://evil.test/a.png" width="2" height="2"/>',
          ),
        },
        "OPS/a.png": { mediaType: "image/png", bytes: PNG_1X1 },
      },
      [["OPS/v.svg", "image"]],
    );
    const url = broker.get("OPS/v.svg", "image");
    expect(url).toMatch(/^data:image\/svg\+xml;base64,/);
    const markup = decode(url);
    expect(markup).toContain("<rect");
    expect(markup).toContain("data:image/png;base64,");
    expect(markup).not.toMatch(/script|onclick|evil\.test|alert/);
    expect(markup).toMatch(/^<svg[^>]*xmlns=/);
  });

  it("refuses an SVG with a doctype entity or no svg root", async () => {
    const broker = await admit(
      {
        "OPS/e.svg": {
          mediaType: "image/svg+xml",
          bytes: new TextEncoder().encode(
            '<!DOCTYPE svg [<!ENTITY a "b">]><svg xmlns="http://www.w3.org/2000/svg">&a;</svg>',
          ),
        },
        "OPS/n.svg": { mediaType: "image/svg+xml", bytes: new TextEncoder().encode("<html/>") },
      },
      [
        ["OPS/e.svg", "image"],
        ["OPS/n.svg", "image"],
      ],
    );
    expect(broker.get("OPS/e.svg", "image")).toBeUndefined();
    expect(broker.get("OPS/n.svg", "image")).toBeUndefined();
  });

  it("does not follow an SVG inside an SVG", async () => {
    const broker = await admit(
      {
        "OPS/outer.svg": {
          mediaType: "image/svg+xml",
          bytes: svg('<image xlink:href="inner.svg" width="2" height="2"/>'),
        },
        "OPS/inner.svg": { mediaType: "image/svg+xml", bytes: svg("<rect width='1' height='1'/>") },
      },
      [["OPS/outer.svg", "image"]],
    );
    expect(decode(broker.get("OPS/outer.svg", "image"))).not.toContain("inner.svg");
  });
});

describe("AssetBroker: fonts", () => {
  it("recognises font containers by signature", () => {
    expect(sniffFont(otf())).toBe("font/otf");
    expect(sniffFont(padded(Uint8Array.from([0, 1, 0, 0]), 32))).toBe("font/ttf");
    expect(sniffFont(padded(Uint8Array.from([0x77, 0x4f, 0x46, 0x32]), 32))).toBe("font/woff2");
    expect(sniffFont(new Uint8Array(32))).toBeUndefined();
  });

  it("admits plain fonts and unscrambles obfuscated ones", async () => {
    const id = "urn:uuid:12345678-90ab-cdef-1234-567890abcdef";
    const scrambled = deobfuscateFont(otf(2000), "idpf", id)!;
    const broker = await admit(
      {
        "OPS/plain.otf": { mediaType: "font/otf", bytes: otf() },
        "OPS/idpf.otf": {
          mediaType: "application/vnd.ms-opentype",
          bytes: scrambled,
          obfuscation: "idpf",
        },
        "OPS/raw-but-marked.otf": { mediaType: "font/otf", bytes: otf(), obfuscation: "idpf" },
      },
      [
        ["OPS/plain.otf", "font"],
        ["OPS/idpf.otf", "font"],
        ["OPS/raw-but-marked.otf", "font"],
      ],
    );
    expect(broker.get("OPS/plain.otf", "font")).toMatch(/^data:font\/otf;base64,/);
    expect(broker.get("OPS/idpf.otf", "font")).toMatch(/^data:font\/otf;base64,/);
    expect(broker.get("OPS/raw-but-marked.otf", "font")).toBeUndefined();
    expect(broker.denied["font-unsupported"]).toBe(1);
  });

  it("refuses non-font types, unrecognised bytes and fonts over the count or size limits", async () => {
    const files: Record<string, Entry> = {
      "OPS/css.otf": { mediaType: "text/css", bytes: otf() },
      "OPS/junk.ttf": { mediaType: "font/ttf", bytes: new Uint8Array(100) },
      "OPS/big.otf": { mediaType: "font/otf", bytes: otf(LAYOUT_LIMITS.fonts.member + 1) },
    };
    const wants: Array<[string, "font"]> = Object.keys(files).map((p) => [p, "font"]);
    for (let i = 0; i < LAYOUT_LIMITS.fonts.count + 1; i++) {
      files[`OPS/f${i}.otf`] = { mediaType: "font/otf", bytes: otf() };
      wants.push([`OPS/f${i}.otf`, "font"]);
    }
    const broker = await admit(files, wants);
    expect(broker.get("OPS/css.otf", "font")).toBeUndefined();
    expect(broker.get("OPS/junk.ttf", "font")).toBeUndefined();
    expect(broker.get("OPS/big.otf", "font")).toBeUndefined();
    expect(wants.filter(([path]) => broker.get(path, "font"))).toHaveLength(
      LAYOUT_LIMITS.fonts.count,
    );
    expect(broker.denied["font-limit"]).toBe(2);
  });
});

describe("AssetBroker: audio and video", () => {
  it("embeds allow-listed types within the size limit and nothing else", async () => {
    const broker = await admit(
      {
        "OPS/a.mp3": { mediaType: "audio/mpeg", bytes: new Uint8Array(100) },
        "OPS/v.mp4": { mediaType: "video/mp4", bytes: new Uint8Array(100) },
        "OPS/v.flv": { mediaType: "video/x-flv", bytes: new Uint8Array(100) },
        "OPS/big.mp4": {
          mediaType: "video/mp4",
          bytes: new Uint8Array(LAYOUT_LIMITS.media.member + 1),
        },
        "OPS/a.js": { mediaType: "application/javascript", bytes: new Uint8Array(10) },
      },
      [
        ["OPS/a.mp3", "audio"],
        ["OPS/v.mp4", "video"],
        ["OPS/v.flv", "video"],
        ["OPS/big.mp4", "video"],
        ["OPS/a.js", "audio"],
      ],
    );
    expect(broker.get("OPS/a.mp3", "audio")).toMatch(/^data:audio\/mpeg;base64,/);
    expect(broker.get("OPS/v.mp4", "video")).toMatch(/^data:video\/mp4;base64,/);
    expect(broker.get("OPS/v.flv", "video")).toBeUndefined();
    expect(broker.get("OPS/big.mp4", "video")).toBeUndefined();
    expect(broker.get("OPS/a.js", "audio")).toBeUndefined();
  });

  it("limits the media embedded in one chapter", async () => {
    const files: Record<string, Entry> = {};
    const wants: Array<[string, "video"]> = [];
    for (let i = 0; i < 3; i++) {
      files[`OPS/m${i}.mp4`] = { mediaType: "video/mp4", bytes: new Uint8Array(4 * MiB + 1) };
      wants.push([`OPS/m${i}.mp4`, "video"]);
    }
    const broker = await admit(files, wants);
    expect(wants.filter(([path]) => broker.get(path, "video"))).toHaveLength(1);
    expect(broker.denied["video-limit"]).toBe(2);
  });
});

describe("AssetCache", () => {
  it("serves repeat requests from memory instead of re-reading the package", async () => {
    const cache = new AssetCache();
    const files = { "OPS/a.png": { mediaType: "image/png", bytes: PNG_1X1 } };
    const reads: string[] = [];
    await admit(files, [["OPS/a.png", "image"]], cache, reads);
    const second = await admit(files, [["OPS/a.png", "image"]], cache, reads);
    expect(second.get("OPS/a.png", "image")).toBeDefined();
    expect(reads).toEqual(["OPS/a.png"]);
  });

  it("still applies each chapter's own budget to cached assets", async () => {
    const cache = new AssetCache();
    const files: Record<string, Entry> = {};
    for (let i = 0; i < LAYOUT_LIMITS.images.count + 1; i++)
      files[`OPS/c${i}.png`] = { mediaType: "image/png", bytes: PNG_1X1 };
    const wants = Object.keys(files).map((p) => [p, "image"] as [string, "image"]);
    await admit(files, wants.slice(0, 5), cache);
    const broker = await admit(files, wants, cache);
    expect(wants.filter(([path]) => broker.get(path, "image"))).toHaveLength(
      LAYOUT_LIMITS.images.count,
    );
  });
});

describe("AssetBroker with a real package", () => {
  it("reads a deobfuscated font through the opened EPUB", async () => {
    const id = "urn:uuid:12345678-90ab-cdef-1234-567890abcdef";
    const scrambled = deobfuscateFont(otf(2000), "idpf", id)!;
    const book = await openEbook(
      ebookFixture({
        "META-INF/encryption.xml":
          '<encryption xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/><enc:CipherData><enc:CipherReference URI="OPS/f.otf"/></enc:CipherData></enc:EncryptedData></encryption>',
        "OPS/book.opf": `<package version="3.0" unique-identifier="u"><metadata><dc:identifier id="u" xmlns:dc="urn:dc">${id}</dc:identifier></metadata><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/><item id="f" href="f.otf" media-type="font/otf"/></manifest><spine><itemref idref="c"/></spine></package>`,
        "OPS/c.xhtml": "<html><body><p>x</p></body></html>",
        "OPS/f.otf": scrambled,
      }),
    );
    const broker = new AssetBroker(book.publication);
    broker.want("OPS/f.otf", "font");
    await broker.prepare();
    expect(broker.get("OPS/f.otf", "font")).toMatch(/^data:font\/otf;base64,/);
  });
});
