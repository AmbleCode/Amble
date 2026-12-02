import { OfficeReadError } from "../model";
import type { XmlNode } from "../xml";
import { Buffer } from "buffer";
import { rasterPixels, rasterMime } from "./image-budget";

const tags = new Set([
  "svg",
  "g",
  "defs",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "textpath",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "mask",
  "pattern",
  "image",
  "title",
  "desc",
  "style",
  "use",
]);
const local = (name: string) => name.split(":").at(-1)!.toLowerCase();
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]!,
  );
function svgLength(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const match = value.trim().match(/^([+]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)(px|pt|pc|mm|cm|in)?$/i);
  if (!match) throw new OfficeReadError("OFFICE_INVALID");
  const units: Record<string, number> = {
    px: 1,
    pt: 4 / 3,
    pc: 16,
    mm: 96 / 25.4,
    cm: 96 / 2.54,
    in: 96,
  };
  return Number(match[1]) * units[(match[2] ?? "px").toLowerCase()];
}
function attributes(
  node: XmlNode,
  onRaster: (bytes: Uint8Array) => void,
  append: (text: string, rawLength?: number) => string,
) {
  return Object.entries(node.attributes)
    .filter(([name, value]) => {
      const key = local(name);
      if (key.startsWith("on")) return false;
      if (key === "href") {
        if (/^#[a-z\d_.:-]+$/i.test(value)) return true;
        if (!/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z\d+/=\r\n]+$/i.test(value))
          return false;
        const bytes = Uint8Array.from(Buffer.from(value.slice(value.indexOf(",") + 1), "base64"));
        if (bytes.length > 8 * 1024 * 1024 || rasterPixels(bytes) === null)
          throw new OfficeReadError("OFFICE_LIMIT");
        if (rasterMime(bytes) !== value.slice(5, value.indexOf(";")).toLowerCase())
          throw new OfficeReadError("OFFICE_INVALID");
        onRaster(bytes);
        return true;
      }
      // Use explicit SVG paint/geometry attributes. Arbitrary styles cannot initiate resource reads.
      if (key === "style") return false;
      if (/url\s*\(/i.test(value)) return /^url\(\s*["']?#[a-z\d_.:-]+["']?\s*\)$/i.test(value);
      return true;
    })
    .map(([name, value]) => {
      append("", name.length + value.length + 4);
      return append(` ${name}="${escape(value)}"`);
    })
    .join("");
}
export function svgViewport(root: XmlNode) {
  const box = root.attributes.viewBox?.trim().split(/\s+/).map(Number);
  if (
    box &&
    (box.length !== 4 || box.some((value) => !Number.isFinite(value)) || box[2] <= 0 || box[3] <= 0)
  )
    throw new OfficeReadError("OFFICE_INVALID");
  const width = svgLength(root.attributes.width, box?.[2] ?? 300);
  const height = svgLength(root.attributes.height, box?.[3] ?? 150);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 12000 ||
    height > 12000 ||
    width * height > 16_000_000
  )
    throw new OfficeReadError("OFFICE_LIMIT");
  const authored = Boolean(box || (root.attributes.width && root.attributes.height));
  return { width, height, authored };
}
/** Self-contained vector image subset, with no executable/foreign document or external reference. */
export function safeSvg(
  tree: XmlNode,
  onRaster: (bytes: Uint8Array) => void = (bytes) => {
    rasterPixels(bytes);
  },
  onViewportPixels: (pixels: number) => void = () => {},
): string {
  const root = tree.children.find((node) => local(node.name) === "svg");
  if (!root) throw new OfficeReadError("OFFICE_INVALID");
  const { width, height } = svgViewport(root);
  onViewportPixels(width * height);
  root.attributes.width = String(width);
  root.attributes.height = String(height);
  let outputLength = 0;
  const append = (text: string, rawLength = 0) => {
    if (outputLength + Math.max(text.length, rawLength) > 24 * 1024 * 1024)
      throw new OfficeReadError("OFFICE_LIMIT");
    outputLength += text.length;
    return text;
  };
  let nodes = 0;
  function render(node: XmlNode): string {
    if (++nodes > 5000) throw new OfficeReadError("OFFICE_LIMIT");
    if (node.name === "#text") return append(escape(node.text));
    if (!tags.has(local(node.name)) || local(node.name) === "style") return "";
    const opening = append(`<${node.name}`) + attributes(node, onRaster, append) + append(">");
    const closing = append(`</${node.name}>`);
    return opening + node.children.map(render).join("") + closing;
  }
  return render(root);
}
