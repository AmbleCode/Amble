import { OFFICE_LIMITS as limits, OfficeReadError, type OfficeBlock } from "./model.js";
import { descendants, plainText, type XmlNode } from "./xml.js";
export class OutputBudget {
  private text = 0;
  private cells = 0;
  private blocks = 0;
  cell(value: string) {
    this.characters(value);
    if (++this.cells > limits.tableCells) throw new OfficeReadError("OFFICE_LIMIT");
  }
  private characters(value: string) {
    if ((this.text += value.length) > limits.text) throw new OfficeReadError("OFFICE_LIMIT");
  }
  append(output: OfficeBlock[], block: OfficeBlock) {
    if (++this.blocks > limits.blocks) throw new OfficeReadError("OFFICE_LIMIT");
    if (block.kind !== "table") this.characters(block.text);
    output.push(block);
  }
}
const hiddenWordNodes = new Set(["w:del", "w:instrText", "w:object", "w:drawing"]);
function deletedWordRow(node: XmlNode): boolean {
  return (
    node.name === "w:tr" &&
    node.children.some(
      (property) =>
        property.name === "w:trPr" && property.children.some((marker) => marker.name === "w:del"),
    )
  );
}
function wordCellText(node: XmlNode): string {
  const paragraphs: string[] = [];
  function visit(current: XmlNode) {
    if (hiddenWordNodes.has(current.name) || deletedWordRow(current)) return;
    if (current.name === "w:p") paragraphs.push(wordText(current));
    else for (const child of current.children) visit(child);
  }
  visit(node);
  return paragraphs.join("\n").trim();
}
function tableRows(node: XmlNode, rowName: string): XmlNode[] {
  const result: XmlNode[] = [];
  function visit(current: XmlNode) {
    for (const child of current.children) {
      if (deletedWordRow(child) || hiddenWordNodes.has(child.name)) continue;
      if (["w:tbl", "table:table", "a:tbl"].includes(child.name)) continue;
      if (child.name === rowName) result.push(child);
      else visit(child);
    }
  }
  visit(node);
  return result;
}
export function tableData(
  node: XmlNode,
  rowName: string,
  cellName: string,
  extract: (cell: XmlNode) => string,
  budget: OutputBudget,
) {
  const rows: string[][] = [];
  for (const row of tableRows(node, rowName)) {
    if (rows.length >= limits.tableCells) throw new OfficeReadError("OFFICE_LIMIT");
    const cells: string[] = [];
    for (const cell of row.children.filter((c) => c.name === cellName)) {
      const text = extract(cell);
      budget.cell(text);
      cells.push(text);
    }
    rows.push(cells);
  }
  return rows;
}
export function drawingText(node: XmlNode): string {
  if (["a:t", "a:br", "a:tab"].includes(node.name))
    return node.name === "a:tab" ? "\t" : plainText(node);
  return node.children.map(drawingText).join("");
}
export function blocks(node: XmlNode, word: boolean, budget: OutputBudget): OfficeBlock[] {
  const result: OfficeBlock[] = [];
  function visit(current: XmlNode) {
    if (word && hiddenWordNodes.has(current.name)) return;
    const table = word ? "w:tbl" : "table:table";
    const paragraph = word ? "w:p" : "text:p";
    if (current.name === table) {
      const rows = tableData(
        current,
        word ? "w:tr" : "table:table-row",
        word ? "w:tc" : "table:table-cell",
        (cell) =>
          word ? wordCellText(cell) : descendants(cell, paragraph).map(plainText).join("\n").trim(),
        budget,
      );
      budget.append(result, { kind: "table", rows });
    } else if (current.name === paragraph || current.name === "text:h") {
      const block = paragraphBlock(current, word);
      if (block) budget.append(result, block);
    } else if (current.name === "text:list-item") {
      for (const child of current.children) {
        if (child.name === "text:p") {
          const text = plainText(child).trim();
          if (text) budget.append(result, { kind: "list-item", text });
        } else visit(child);
      }
    } else for (const child of current.children) visit(child);
    if (result.length > limits.blocks) throw new OfficeReadError("OFFICE_LIMIT");
  }
  visit(node);
  return result;
}
function paragraphBlock(node: XmlNode, word: boolean): OfficeBlock | null {
  const style = descendants(node, "w:pStyle")[0]?.attributes["w:val"] ?? "";
  const level = word
    ? Number(/heading\s*(\d)/i.exec(style)?.[1])
    : Number(node.attributes["text:outline-level"]);
  const heading = node.name === "text:h" || !!level || /^(title|subtitle)$/i.test(style);
  const text = word ? wordText(node).trim() : plainText(node).trim();
  if (!text) return null;
  if (heading) return { kind: "heading", text, level: Math.min(6, level || 1) };
  if (descendants(node, "w:numPr").length) return { kind: "list-item", text };
  return { kind: "paragraph", text };
}
function wordText(node: XmlNode): string {
  if (hiddenWordNodes.has(node.name)) return "";
  if (["w:t", "w:tab", "w:br"].includes(node.name)) return plainText(node);
  return node.children.map(wordText).join("");
}
