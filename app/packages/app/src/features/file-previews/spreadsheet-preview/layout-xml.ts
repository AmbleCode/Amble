import { parseBoundedRenderXml } from "@/features/file-previews/office-preview/rendering/index";
import { SHEET_LAYOUT_LIMITS } from "./layout-types";
export type RenderNode = Awaited<ReturnType<typeof parseBoundedRenderXml>>;
export const local = (name: string) => name.split(":").at(-1) ?? name;
export const childNodes = (node: RenderNode, name: string) =>
  node.children.filter((child) => local(child.name) === name);
export const firstNode = (node: RenderNode | undefined, name: string) =>
  node?.children.find((child) => local(child.name) === name);
export function valueText(node: RenderNode | undefined): string {
  if (!node) return "";
  if (node.name === "#text") return node.text;
  return node.children.map(valueText).join("");
}
export function allNodes(node: RenderNode, name: string): RenderNode[] {
  const found: RenderNode[] = [];
  const pending = [node];
  while (pending.length) {
    const next = pending.pop()!;
    if (local(next.name) === name) found.push(next);
    for (let i = next.children.length - 1; i >= 0; i--) pending.push(next.children[i]);
  }
  return found;
}
export function checkedNumber(
  value: string | undefined,
  fallback = 0,
  maximum = 1_000_000,
): number {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > maximum)
    throw new Error("SPREADSHEET_LAYOUT_INVALID");
  return number;
}
export function packageTarget(part: string, target: string): string | null {
  if (
    /^[a-z][a-z\d+.-]*:|^[/\\]|[?#%\\]/i.test(target) ||
    [...target].some((character) => character.charCodeAt(0) < 32)
  )
    return null;
  const segments = part.split("/").slice(0, -1);
  for (const segment of target.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (!segments.length) return null;
      segments.pop();
    } else segments.push(segment);
  }
  return segments.join("/");
}
export function relsPart(part: string): string {
  const pieces = part.split("/");
  const last = pieces.pop();
  return [...pieces, "_rels", `${last}.rels`].join("/");
}
export interface PackageRelationship {
  target: string | null;
  type: string;
  external: boolean;
}
export interface LayoutPackage {
  files: Map<string, Uint8Array>;
  signal: AbortSignal;
  nodes: { nodes: number; text: number; attributes: number };
  graphics: number;
  chartPoints: number;
  pixels: number;
  xmlBytes: number;
}
export function checkLayoutCurrent(pkg: LayoutPackage): void {
  if (pkg.signal.aborted) throw new Error("SPREADSHEET_LAYOUT_CANCELLED");
}
export async function packageXml(
  pkg: LayoutPackage,
  name: string,
): Promise<RenderNode | undefined> {
  checkLayoutCurrent(pkg);
  const bytes = pkg.files.get(name);
  if (!bytes) return undefined;
  pkg.xmlBytes += bytes.length;
  if (
    pkg.xmlBytes > SHEET_LAYOUT_LIMITS.expandedBytes ||
    bytes.length > SHEET_LAYOUT_LIMITS.xmlBytes
  )
    throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  const tree = await parseBoundedRenderXml(bytes, pkg.nodes);
  checkLayoutCurrent(pkg);
  return tree;
}
export async function packageRelationships(
  pkg: LayoutPackage,
  part: string,
): Promise<Map<string, PackageRelationship>> {
  const tree = await packageXml(pkg, relsPart(part));
  const relationships = new Map<string, PackageRelationship>();
  if (!tree) return relationships;
  for (const node of allNodes(tree, "Relationship")) {
    const id = node.attributes.Id;
    if (!id || relationships.has(id)) throw new Error("SPREADSHEET_LAYOUT_INVALID");
    const external = node.attributes.TargetMode === "External";
    relationships.set(id, {
      target: external ? null : packageTarget(part, node.attributes.Target ?? ""),
      type: node.attributes.Type ?? "",
      external,
    });
  }
  return relationships;
}
