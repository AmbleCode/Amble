import { createRequire } from "node:module";
import { open } from "node:fs/promises";
import { dirname, join } from "node:path";

const folders: Readonly<Record<string, string>> = {
  cMapUrl: "cmaps",
  standardFontDataUrl: "standard_fonts",
};

/** Only installed decoder assets can be read. PDF bytes never supply a URL or path. */
export class LocalPdfAssets {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const folder = folders[kind];
    if (!folder || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,180}$/.test(filename) || filename.includes(".."))
      throw new Error("PDF_ASSET_UNAVAILABLE");
    const require = createRequire(import.meta.url);
    const root = dirname(require.resolve("pdfjs-dist/package.json"));
    const handle = await open(join(root, folder, filename), "r");
    try {
      const stat = await handle.stat();
      const maximum = 2 * 1024 * 1024;
      if (!stat.isFile() || stat.size > maximum) throw new Error("PDF_ASSET_UNAVAILABLE");
      const bytes = new Uint8Array(stat.size + 1);
      let total = 0;
      while (total < bytes.length) {
        const read = await handle.read(bytes, total, bytes.length - total, total);
        if (!read.bytesRead) break;
        total += read.bytesRead;
      }
      if (total !== stat.size) throw new Error("PDF_ASSET_UNAVAILABLE");
      return bytes.subarray(0, total);
    } finally {
      await handle.close();
    }
  }
}
