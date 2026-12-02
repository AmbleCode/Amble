import { OFFICE_LIMITS as limits, OfficeReadError } from "./model.js";

export interface XmlNode {
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  text: string;
}
import { validateMarkup, type XmlBudget } from "./xml-validation.js";
export type { XmlBudget } from "./xml-validation.js";
export async function parseOfficeXml(
  bytes: Uint8Array,
  budget: XmlBudget = { nodes: 0, text: 0, attributes: 0 },
): Promise<XmlNode> {
  const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new OfficeReadError("OFFICE_INVALID");
  validateMarkup(source, budget);
  const { Parser } = await import("htmlparser2");
  const root: XmlNode = {
    name: "root",
    attributes: {},
    children: [],
    text: "",
  };
  const stack = [root];
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        if (++budget.nodes > limits.nodes || stack.length > limits.depth)
          throw new OfficeReadError("OFFICE_LIMIT");
        const node = { name, attributes, children: [], text: "" };
        stack[stack.length - 1].children.push(node);
        stack.push(node);
      },
      ontext(value) {
        if (++budget.nodes > limits.nodes || (budget.text += value.length) > limits.text)
          throw new OfficeReadError("OFFICE_LIMIT");
        const parent = stack[stack.length - 1];
        parent.children.push({
          name: "#text",
          attributes: {},
          children: [],
          text: value,
        });
      },
      onclosetag(name) {
        if (stack.length === 1 || stack[stack.length - 1].name !== name)
          throw new OfficeReadError("OFFICE_INVALID");
        stack.pop();
      },
      onerror() {
        throw new OfficeReadError("OFFICE_INVALID");
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.end(source);
  if (stack.length !== 1 || root.children.filter((n) => n.name !== "#text").length !== 1)
    throw new OfficeReadError("OFFICE_INVALID");
  return root;
}
export function descendants(node: XmlNode, name: string): XmlNode[] {
  const found: XmlNode[] = [];
  for (const child of node.children) {
    if (child.name === name) found.push(child);
    found.push(...descendants(child, name));
  }
  return found;
}
export function plainText(node: XmlNode): string {
  if (node.name === "#text") return node.text;
  if (["w:tab", "text:tab"].includes(node.name)) return "\t";
  if (["w:br", "a:br", "text:line-break"].includes(node.name)) return "\n";
  if (node.name === "text:s")
    return " ".repeat(Math.min(100, Number(node.attributes["text:c"]) || 1));
  const parts: string[] = [];
  let length = 0;
  for (const child of node.children) {
    const text = plainText(child);
    if ((length += text.length) > limits.text) throw new OfficeReadError("OFFICE_LIMIT");
    parts.push(text);
  }
  return parts.join("");
}
