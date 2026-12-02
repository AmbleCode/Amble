import { OfficeReadError } from "../model";
import type { XmlBudget, XmlNode } from "../xml";
import { parseOfficeXml } from "../xml";

const localName = (name: string) => name.split(":").at(-1)!;
function elements(tree: XmlNode): XmlNode[] {
  return tree.children.filter((node) => node.name !== "#text");
}
export function localPartTarget(relationshipPart: string, target: string): string {
  let value: string;
  try {
    value = decodeURIComponent(target);
  } catch {
    throw new OfficeReadError("OFFICE_INVALID");
  }
  if (
    /^[a-z][a-z\d+.-]*:|^[/\\]|[?#\\]/i.test(value) ||
    [...value].some((character) => character.charCodeAt(0) < 32)
  )
    throw new OfficeReadError("OFFICE_INVALID");
  const path = relationshipPart === "_rels/.rels" ? [] : relationshipPart.split("/").slice(0, -2);
  for (const segment of value.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (!path.length) throw new OfficeReadError("OFFICE_INVALID");
      path.pop();
    } else path.push(segment);
  }
  if (!path.length) throw new OfficeReadError("OFFICE_INVALID");
  return path.join("/");
}
export interface PartAdmission {
  xml: Map<string, XmlNode>;
  mime: Map<string, string>;
  requiredXml: Set<string>;
  images: Set<string>;
}
function declaredMimes(tree: XmlNode, files: Map<string, Uint8Array>): Map<string, string> {
  const extensions = new Map<string, string>(),
    mime = new Map<string, string>();
  for (const node of elements(tree)[0]?.children ?? []) {
    const contentType = node.attributes.ContentType?.toLowerCase();
    if (!contentType || !contentType.includes("/")) throw new OfficeReadError("OFFICE_INVALID");
    if (localName(node.name) === "Default") {
      const extension = node.attributes.Extension?.toLowerCase();
      if (!extension || extensions.has(extension)) throw new OfficeReadError("OFFICE_INVALID");
      extensions.set(extension, contentType);
    } else if (localName(node.name) === "Override") {
      const name = localPartTarget(
        "_rels/.rels",
        (node.attributes.PartName ?? "").replace(/^\//, ""),
      );
      if (!name || mime.has(name)) throw new OfficeReadError("OFFICE_INVALID");
      if (files.has(name)) mime.set(name, contentType);
    }
  }
  for (const name of files.keys())
    if (!mime.has(name)) {
      const contentType = extensions.get(name.split(".").at(-1)!.toLowerCase());
      if (contentType) mime.set(name, contentType);
    }
  return mime;
}
function requiresXml(name: string, bytes: Uint8Array, contentType: string) {
  const prefix = new TextDecoder().decode(bytes.subarray(0, 256)).trimStart();
  return (
    /\.(xml|rels|svg)$/i.test(name) ||
    /(?:\/xml|\+xml)$/.test(contentType) ||
    prefix.startsWith("<?xml") ||
    /^<(?:[a-z][\w.-]*:)?(?:svg|Relationships|document|styles|hdr|ftr|theme|sld|chartSpace)\b/i.test(
      prefix,
    )
  );
}
function xmlTargets(name: string, tree: XmlNode, images: Set<string>): string[] {
  const targets: string[] = [];
  for (const relationship of elements(tree)[0]?.children ?? []) {
    if (
      localName(relationship.name) !== "Relationship" ||
      relationship.attributes.TargetMode === "External"
    )
      continue;
    const target = relationship.attributes.Target ?? "";
    if (/^[a-z][a-z\d+.-]*:|^[/\\]/i.test(target)) continue;
    const role = relationship.attributes.Type?.split("/").at(-1) ?? "";
    if (role === "image") images.add(localPartTarget(name, target));
    if (
      role &&
      ![
        "image",
        "font",
        "oleObject",
        "package",
        "vbaProject",
        "audio",
        "video",
        "media",
        "printerSettings",
        "hyperlink",
      ].includes(role)
    )
      targets.push(localPartTarget(name, target));
  }
  return targets;
}
export async function classifyLayoutParts(
  files: Map<string, Uint8Array>,
  budget: XmlBudget,
): Promise<PartAdmission> {
  const xml = new Map<string, XmlNode>(),
    requiredXml = new Set<string>(),
    images = new Set<string>();
  let mime = new Map<string, string>();
  const typesBytes = files.get("[Content_Types].xml");
  if (typesBytes) {
    const types = await parseOfficeXml(typesBytes, budget);
    xml.set("[Content_Types].xml", types);
    mime = declaredMimes(types, files);
  }
  for (const [name, bytes] of files) {
    if (requiresXml(name, bytes, mime.get(name) ?? "")) {
      if (!xml.has(name)) xml.set(name, await parseOfficeXml(bytes, budget));
    }
    if (!name.endsWith(".rels")) continue;
    const tree = xml.get(name)!;
    xmlTargets(name, tree, images).forEach((target) => requiredXml.add(target));
  }
  for (const name of requiredXml) {
    const bytes = files.get(name);
    if (bytes && !xml.has(name)) xml.set(name, await parseOfficeXml(bytes, budget));
  }
  return { xml, mime, requiredXml, images };
}
