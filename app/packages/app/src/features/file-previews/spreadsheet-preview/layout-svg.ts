import { local, type RenderNode } from "./layout-xml";

/** Refuse recursive paint references before SvgXml/native SVG resolution. */
export function validateSavedSvgReferences(tree: RenderNode): void {
  const graph = new Map<string, Set<string>>();
  const pending: { node: RenderNode; owner: string | undefined }[] = [
    { node: tree, owner: undefined },
  ];
  const declared = new Set<string>();
  let count = 0;
  while (pending.length) {
    if (++count > 5000) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
    const { node, owner } = pending.pop()!;
    const id = node.attributes.id;
    if (id) {
      if (declared.has(id)) throw new Error("SPREADSHEET_LAYOUT_INVALID");
      declared.add(id);
    }
    const key = id ?? owner;
    for (const [name, value] of Object.entries(node.attributes)) {
      if (local(name) === "href" && value.startsWith("#"))
        throw new Error("SPREADSHEET_LAYOUT_INVALID");
      const edges = key ? (graph.get(key) ?? new Set<string>()) : null;
      if (edges) {
        for (const match of value.matchAll(/url\(\s*["']?#([a-z\d_.:-]+)["']?\s*\)/gi))
          edges.add(match[1]);
        graph.set(key!, edges);
      }
    }
    for (const child of node.children) pending.push({ node: child, owner: key });
  }
  validatePaintGraph(graph);
}
function validatePaintGraph(graph: Map<string, Set<string>>): void {
  const states = new Map<string, number>();
  for (const id of graph.keys()) {
    const walk = [{ id, exit: false, depth: 0 }];
    while (walk.length) {
      const next = walk.pop()!;
      if (next.exit) {
        states.set(next.id, 2);
        continue;
      }
      if (states.get(next.id) === 1 || next.depth >= 32)
        throw new Error("SPREADSHEET_LAYOUT_INVALID");
      if (states.get(next.id) === 2) continue;
      states.set(next.id, 1);
      walk.push({ ...next, exit: true });
      for (const target of graph.get(next.id) ?? [])
        walk.push({ id: target, exit: false, depth: next.depth + 1 });
    }
  }
}
