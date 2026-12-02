import { Parser } from "htmlparser2";

export interface XmlNode {
  name: string;
  attributes: Record<string, string>;
  start: number;
  openEnd: number;
  end: number;
  closeStart: number;
  children: XmlNode[];
}
export interface Replacement {
  start: number;
  end: number;
  text: string;
}
export class SpreadsheetEditError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "SpreadsheetEditError";
  }
}
export function fail(code = "SPREADSHEET_EDIT_UNSUPPORTED"): never {
  throw new SpreadsheetEditError(code);
}
export const localName = (name: string) => name.split(":").at(-1);
export const prefix = (node: XmlNode) =>
  node.name.includes(":") ? node.name.split(":")[0] + ":" : "";
const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
export const escapeXml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => entities[character]);

/** Offsets retain unknown XML. Parsing never resolves external entities. */
export function xmlNodes(xml: string): XmlNode[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) fail();
  const roots: XmlNode[] = [],
    stack: XmlNode[] = [];
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        const node: XmlNode = {
          name,
          attributes,
          start: parser.startIndex,
          openEnd: parser.endIndex + 1,
          end: 0,
          closeStart: 0,
          children: [],
        };
        (stack.at(-1)?.children ?? roots).push(node);
        stack.push(node);
      },
      onclosetag() {
        const node = stack.pop() ?? fail();
        node.end = parser.endIndex + 1;
        node.closeStart = parser.startIndex;
      },
      onerror() {
        fail();
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.end(xml);
  if (stack.length) fail();
  return roots;
}
export function children(node: XmlNode, name: string) {
  return node.children.filter((n) => localName(n.name) === name);
}
export function one(nodes: XmlNode[], name: string): XmlNode {
  return nodes.find((n) => localName(n.name) === name) ?? fail();
}
export function replaceXml(xml: string, changes: Replacement[]): string {
  const points = new Map<number, Replacement>();
  const replacements = changes
    .filter((change) => {
      if (change.start !== change.end) return true;
      const point = points.get(change.start);
      if (point) point.text += change.text;
      else points.set(change.start, { ...change });
      return false;
    })
    .concat([...points.values()]);
  let previous = xml.length + 1;
  for (const change of replacements.sort((a, b) => b.start - a.start || b.end - a.end)) {
    if (change.end > previous || change.start < 0) fail();
    xml = xml.slice(0, change.start) + change.text + xml.slice(change.end);
    previous = change.start;
  }
  return xml;
}
export function tag(
  node: Pick<XmlNode, "name" | "attributes">,
  attributes = node.attributes,
): string {
  return `<${node.name}${Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${escapeXml(value)}"`)
    .join("")}>`;
}
export function isSelfClosing(xml: string, node: XmlNode) {
  return xml.slice(node.start, node.openEnd).endsWith("/>");
}
export function updateAttributes(
  xml: string,
  node: XmlNode,
  updates: Record<string, string>,
): Replacement {
  const end = isSelfClosing(xml, node) ? "/>" : ">";
  return {
    start: node.start,
    end: node.openEnd,
    text: tag(node, { ...node.attributes, ...updates }).replace(/>$/, end),
  };
}
