import { renderSafeSvg } from "./guards";
import type { XmlNode } from "./xml-tree";

export type Counter = Record<string, number>;
export const bump = (counter: Counter, key: string, by = 1) => {
  counter[key] = (counter[key] ?? 0) + by;
};

const local = (name: string) => name.split(":").at(-1)?.toLowerCase() ?? "";
const HREF_KEYS = new Set(["href", "xlink:href"]);
/** A scheme or network-path reference: never resolved against the package. */
export const EXTERNAL = /^[a-z][a-z\d+.-]*:|^[/\\]{2}/i;

export interface SvgAssets {
  /** A prepared raster data URL for a package-relative href, or undefined. */
  image(href: string): string | undefined;
}

/**
 * Make a parsed SVG ready for the shared safe-SVG pass: package images become admitted data URLs
 * (the shared pass only keeps data images and fragments), and what the shared pass will drop is
 * counted so it is never presented as rendered. Mutates `root`.
 */
export function prepareSvgTree(root: XmlNode, assets: SvgAssets, counter: Counter): void {
  const visit = (node: XmlNode) => {
    if (node.name === "#text") return;
    const name = local(node.name);
    if (name === "style") bump(counter, "svg-style");
    if ("style" in node.attributes) bump(counter, "svg-style");
    if (name === "image") {
      for (const key of Object.keys(node.attributes).filter((k) =>
        HREF_KEYS.has(k.toLowerCase()),
      )) {
        const href = node.attributes[key];
        const data = EXTERNAL.test(href) ? undefined : assets.image(href);
        if (data) node.attributes[key] = data;
        else {
          delete node.attributes[key];
          bump(counter, href.startsWith("data:") ? "svg-image-data" : "svg-image");
        }
      }
    }
    for (const child of node.children) visit(child);
  };
  visit(root);
}

/** Serialize a prepared `<svg>` element through the shared safe subset. */
export function serializeSvg(
  svg: XmlNode,
  counter: Counter,
  reservePixels?: (pixels: number) => boolean,
): ReturnType<typeof renderSafeSvg> {
  const result = renderSafeSvg(
    { name: "root", attributes: {}, children: [svg], text: "" },
    reservePixels,
  );
  if (!result.ok) bump(counter, result.reason === "limit" ? "svg-limit" : "svg-invalid");
  return result;
}
