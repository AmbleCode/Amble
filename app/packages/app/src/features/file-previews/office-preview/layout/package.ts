import { strToU8, zipSync } from "fflate";
import { OFFICE_LIMITS, OfficeReadError } from "../model";
import { readOfficePackage } from "../package";
import type { XmlNode } from "../xml";
import { rasterPixels, rasterMime } from "./image-budget";
import { safeSvg } from "./svg";
import { classifyLayoutParts, type PartAdmission } from "./part-admission";

export const LAYOUT_LIMITS = {
  bytes: 32 * 1024 * 1024,
  html: 24 * 1024 * 1024,
  pages: 200,
  images: 100,
  imagePixels: 32_000_000,
} as const;

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]!,
  );
function serialize(node: XmlNode): string {
  if (node.name === "#text") return escape(node.text);
  if (node.name === "root") return node.children.map(serialize).join("");
  const attributes = Object.entries(node.attributes)
    .map(([key, value]) => ` ${key}="${escape(value)}"`)
    .join("");
  return `<${node.name}${attributes}>${node.children.map(serialize).join("")}</${node.name}>`;
}
function localRelationship(node: XmlNode) {
  if (node.name.split(":").at(-1) !== "Relationship") return true;
  const target = node.attributes.Target ?? "";
  return (
    node.attributes.TargetMode !== "External" &&
    ![...target].some((character) => character.charCodeAt(0) < 32) &&
    !/^[a-z][a-z\d+.-]*:|^[/\\]|[?#\\]/i.test(target)
  );
}
function admittedVector(name: string, data: Uint8Array, admission: PartAdmission) {
  const mime = admission.mime.get(name),
    signature = rasterMime(data),
    xml = admission.xml.get(name);
  const svgRoot = xml?.children.some((node) => node.name.split(":").at(-1) === "svg");
  if (mime?.startsWith("image/") && mime !== signature && !(mime === "image/svg+xml" && svgRoot))
    throw new OfficeReadError(signature || xml ? "OFFICE_INVALID" : "OFFICE_UNSUPPORTED");
  if (admission.images.has(name) && !signature && !svgRoot)
    throw new OfficeReadError("OFFICE_UNSUPPORTED");
  if (admission.requiredXml.has(name) && (signature || svgRoot))
    throw new OfficeReadError("OFFICE_INVALID");
  return mime === "image/svg+xml" || svgRoot;
}

/** Renderer receives only validated, bounded local package parts; external relationships are inert. */
export async function prepareLayoutFiles(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const files = await readOfficePackage(
    bytes,
    (name) =>
      !/(?:^|\/)(?:embeddings|activeX|customXml)\//i.test(name) && !/vbaProject\.bin$/i.test(name),
  );
  const budget = { nodes: 0, text: 0, attributes: 0 };
  const admission = await classifyLayoutParts(files, budget);
  let pixels = 0,
    images = 0;
  const reserveRaster = (data: Uint8Array) => {
    const area = rasterPixels(data);
    if (area === null) return;
    if (++images > LAYOUT_LIMITS.images || (pixels += area) > LAYOUT_LIMITS.imagePixels)
      throw new OfficeReadError("OFFICE_LIMIT");
  };
  for (const [name, data] of files) {
    const area = rasterPixels(data);
    const xml = admission.xml.get(name);
    const vector = admittedVector(name, data, admission);
    if (area !== null) {
      if (++images > LAYOUT_LIMITS.images) throw new OfficeReadError("OFFICE_LIMIT");
      if ((pixels += area) > LAYOUT_LIMITS.imagePixels) throw new OfficeReadError("OFFICE_LIMIT");
    }
    if (vector) {
      if (++images > LAYOUT_LIMITS.images) throw new OfficeReadError("OFFICE_LIMIT");
      if (!xml) throw new OfficeReadError("OFFICE_INVALID");
      files.set(
        name,
        strToU8(
          safeSvg(xml, reserveRaster, (viewportArea) => {
            if ((pixels += viewportArea) > LAYOUT_LIMITS.imagePixels)
              throw new OfficeReadError("OFFICE_LIMIT");
          }),
        ),
      );
      continue;
    }
    if (!xml) continue;
    if (name.endsWith(".rels")) {
      for (const container of xml.children.filter(
        (node) => node.name.split(":").at(-1) === "Relationships",
      )) {
        container.children = container.children.filter(localRelationship);
      }
      files.set(name, strToU8(serialize(xml)));
    }
  }
  return files;
}
export async function prepareLayoutPackage(bytes: Uint8Array): Promise<Uint8Array> {
  const files = await prepareLayoutFiles(bytes);
  // Stored entries avoid asking a second ZIP decoder to inflate attacker-controlled streams.
  const output = zipSync(Object.fromEntries(files), { level: 0 });
  if (output.length > LAYOUT_LIMITS.bytes + OFFICE_LIMITS.members * 512)
    throw new OfficeReadError("OFFICE_LIMIT");
  return output;
}
