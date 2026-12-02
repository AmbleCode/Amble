import {
  offlineCss,
  parseBoundedRenderXml,
  rasterPixels,
  safeSvg,
  svgViewport,
} from "@/features/file-previews/office-preview/rendering/index";
import type { XmlNode } from "./xml-tree";

/**
 * The shared, Root-owned render guards (raster pixels incl. animation frames, safe SVG subset,
 * offline CSS, bounded XML) adapted to this reader: their Office diagnostics never reach the EPUB
 * UI, only the reasons below do. Nothing here decides policy; it only translates.
 */
export type RasterMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp";
export type GuardFailure = "unsupported" | "invalid" | "limit";

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/** The raster type named by the file's own signature, or undefined (never trusts the extension). */
export function sniffRaster(bytes: Uint8Array): RasterMime | undefined {
  if (bytes.length >= 8 && bytes[0] === 137 && ascii(bytes, 1, 4) === "PNG") return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6))) return "image/gif";
  if (bytes.length >= 16 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP")
    return "image/webp";
  return undefined;
}

/** Reason for a shared-guard exception: OFFICE_LIMIT is a limit, anything else is invalid input. */
export function guardReason(error: unknown): GuardFailure {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  return code === "OFFICE_LIMIT" ? "limit" : "invalid";
}

/** Decoded pixels (area x declared frames) of a raster, or the reason it must not be decoded. */
export function guardRaster(
  bytes: Uint8Array,
): { ok: true; pixels: number } | { ok: false; reason: GuardFailure } {
  try {
    const pixels = rasterPixels(bytes);
    return pixels === null ? { ok: false, reason: "unsupported" } : { ok: true, pixels };
  } catch (error) {
    return { ok: false, reason: guardReason(error) };
  }
}

export interface XmlBudget {
  nodes: number;
  text: number;
  attributes: number;
}
export const newXmlBudget = (): XmlBudget => ({ nodes: 0, text: 0, attributes: 0 });

/** Bounded XML parse for standalone SVG; never resolves entities or DOCTYPEs. */
export async function parseSvgDocument(
  bytes: Uint8Array,
  budget: XmlBudget,
): Promise<XmlNode | GuardFailure> {
  try {
    return (await parseBoundedRenderXml(bytes, budget)) as XmlNode;
  } catch (error) {
    return guardReason(error);
  }
}

/** The shared safe-SVG subset as markup, or the reason it was refused. */
export function renderSafeSvg(
  tree: XmlNode,
  reservePixels?: (pixels: number) => boolean,
):
  | { ok: true; markup: string; pixels: number; size?: { width: number; height: number } }
  | { ok: false; reason: GuardFailure } {
  const limit = {};
  let pixels = 0;
  const reserve = (area: number) => {
    pixels += area;
    if (pixels > 32_000_000) throw limit;
  };
  try {
    const root = tree.children.find((node) => node.name.split(":").at(-1) === "svg")!;
    const sizing = svgViewport(root as never);
    const markup = safeSvg(tree as never, (bytes) => reserve(rasterPixels(bytes) ?? 0), reserve);
    if (reservePixels?.(pixels) === false) throw limit;
    return {
      ok: true,
      markup,
      pixels,
      size: sizing.authored ? { width: sizing.width, height: sizing.height } : undefined,
    };
  } catch (error) {
    return { ok: false, reason: error === limit ? "limit" : guardReason(error) };
  }
}

/** Defense in depth after this reader's own CSS pass: drops @import and every non-data url(). */
export const finalOfflineCss = (css: string) => offlineCss(css);
