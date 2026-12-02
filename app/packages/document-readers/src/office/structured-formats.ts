import {
  OFFICE_LIMITS as limits,
  OfficeReadError,
  type OfficeBlock,
  type OfficeDocument,
} from "./model.js";
import { descendants, type XmlNode } from "./xml.js";
import { blocks, drawingText, OutputBudget, tableData } from "./content.js";
type XmlLoader = (name: string) => Promise<XmlNode>;
export async function readWord(xml: XmlLoader, budget: OutputBudget) {
  const body = descendants(await xml("word/document.xml"), "w:body")[0];
  if (!body) throw new OfficeReadError("OFFICE_INVALID");
  return [{ title: "Document", blocks: blocks(body, true, budget) }];
}
export async function readOpenDocument(xml: XmlLoader, format: string, budget: OutputBudget) {
  const tree = await xml("content.xml");
  if (format === "odt") {
    const body = descendants(tree, "office:text")[0];
    if (!body) throw new OfficeReadError("OFFICE_INVALID");
    return [{ title: "Document", blocks: blocks(body, false, budget) }];
  }
  const slides = descendants(tree, "draw:page");
  if (slides.length > limits.slides) throw new OfficeReadError("OFFICE_LIMIT");
  return slides.map((slide, i) => ({
    title: slide.attributes["draw:name"] || `Slide ${i + 1}`,
    blocks: blocks(slide, false, budget),
  }));
}
function targets(presentation: XmlNode, relationships: XmlNode) {
  const ids = descendants(presentation, "p:sldId");
  if (ids.length > limits.slides) throw new OfficeReadError("OFFICE_LIMIT");
  const map = new Map<string, XmlNode>();
  for (const rel of descendants(relationships, "Relationship")) {
    const name = rel.attributes.Id;
    if (!name || map.has(name)) throw new OfficeReadError("OFFICE_INVALID");
    map.set(name, rel);
  }
  const seenIds = new Set<string>(),
    seenTargets = new Set<string>();
  return ids.map((id) => {
    const name = id.attributes["r:id"],
      rel = map.get(name),
      target = rel?.attributes.Target ?? "";
    if (
      !name ||
      seenIds.has(name) ||
      seenTargets.has(target) ||
      rel?.attributes.TargetMode === "External" ||
      !/^slides\/slide\d+\.xml$/.test(target)
    )
      throw new OfficeReadError("OFFICE_INVALID");
    seenIds.add(name);
    seenTargets.add(target);
    return target;
  });
}
function shapeBlocks(shape: XmlNode, output: OfficeBlock[], budget: OutputBudget) {
  const placeholder = descendants(shape, "p:ph")[0]?.attributes.type;
  for (const p of descendants(shape, "a:p")) {
    const text = drawingText(p).trim();
    if (!text) continue;
    const props = p.children.find((c) => c.name === "a:pPr");
    const isList =
      !!props &&
      (descendants(props, "a:buChar").length > 0 || descendants(props, "a:buAutoNum").length > 0);
    let kind: "paragraph" | "heading" | "list-item" = "paragraph";
    if (["title", "ctrTitle"].includes(placeholder ?? "")) kind = "heading";
    else if (isList) kind = "list-item";
    budget.append(output, { kind, text });
  }
}
function slideBlocks(tree: XmlNode, budget: OutputBudget) {
  const output: OfficeBlock[] = [];
  for (const shape of descendants(tree, "p:sp")) shapeBlocks(shape, output, budget);
  for (const table of descendants(tree, "a:tbl")) {
    const rows = tableData(
      table,
      "a:tr",
      "a:tc",
      (c) => descendants(c, "a:p").map(drawingText).join("\n"),
      budget,
    );
    budget.append(output, { kind: "table", rows });
  }
  return output;
}
export async function readPresentation(
  xml: XmlLoader,
  budget: OutputBudget,
): Promise<OfficeDocument["pages"]> {
  const presentation = await xml("ppt/presentation.xml"),
    relationships = await xml("ppt/_rels/presentation.xml.rels");
  // All IDs/targets are unique and local before any slide is parsed.
  const names = targets(presentation, relationships),
    pages: OfficeDocument["pages"] = [];
  for (const name of names)
    pages.push({
      title: `Slide ${pages.length + 1}`,
      blocks: slideBlocks(await xml(`ppt/${name}`), budget),
    });
  return pages;
}
