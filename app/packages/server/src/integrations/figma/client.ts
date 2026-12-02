import { z } from "zod";
import { ContextReadError, readContextJson, type ReadContext } from "../context-reader/index.js";
import { figmaApiNodeId, type FigmaFileLink } from "./links.js";

const FileSchema = z.object({
  name: z.string(),
  lastModified: z.string().min(1).max(64),
  document: z.object({
    id: z.string(),
    name: z.string(),
    children: z
      .array(z.object({ id: z.string(), name: z.string(), type: z.string() }))
      .max(2_000)
      .optional(),
  }),
});
const NodeTreeSchema = z.object({
  name: z.string(),
  lastModified: z.string().min(1).max(64),
  nodes: z.record(
    z.string(),
    z.object({
      document: z.object({
        id: z.string(),
        name: z.string(),
        type: z.string(),
        children: z.array(z.unknown()).optional(),
      }),
    }),
  ),
});

interface OutlineNode {
  name: string;
  type: string;
  children?: unknown;
}

const MAX_OUTLINE_NODES = 400;
const MAX_OUTLINE_DEPTH = 4;

function outline(node: unknown, depth: number, output: string[]): void {
  if (output.length >= MAX_OUTLINE_NODES || depth > MAX_OUTLINE_DEPTH) return;
  if (!node || typeof node !== "object") return;
  const entry = node as OutlineNode;
  if (typeof entry.name !== "string" || typeof entry.type !== "string") return;
  output.push(`${"  ".repeat(depth)}- [${entry.type}] ${entry.name.slice(0, 200)}`);
  if (!Array.isArray(entry.children)) return;
  for (const child of entry.children.slice(0, MAX_OUTLINE_NODES)) outline(child, depth + 1, output);
}

/** Figma REST file outline. This reads structure, not rendered pixels. */
export async function fetchFigmaContext(options: {
  token: string;
  link: FigmaFileLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const fileKey = encodeURIComponent(options.link.fileKey);
  const read = async (url: string): Promise<unknown> =>
    readContextJson({
      provider: "Figma",
      url,
      authorization: `Bearer ${options.token}`,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
  const outlineLines: string[] = [];
  let title: string;
  let notice: string;
  if (options.link.nodeId) {
    const apiNodeId = figmaApiNodeId(options.link.nodeId);
    const parsed = NodeTreeSchema.safeParse(
      await read(
        `https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(apiNodeId)}`,
      ),
    );
    if (!parsed.success)
      throw new ContextReadError("invalid_response", "Figma returned an unexpected node response.");
    const node = parsed.data.nodes[apiNodeId];
    if (!node)
      throw new ContextReadError(
        "not_found",
        "Figma could not find that layer in the file. Copy the current share link and try again.",
      );
    title = `Figma: ${node.document.name}`;
    notice = `Layer outline from ${parsed.data.name}, last modified ${parsed.data.lastModified}. Only names and kinds are read; the rendered canvas, styles, text styling and images are not.`;
    outline(node.document, 0, outlineLines);
  } else {
    const parsed = FileSchema.safeParse(
      await read(`https://api.figma.com/v1/files/${fileKey}?depth=2`),
    );
    if (!parsed.success)
      throw new ContextReadError("invalid_response", "Figma returned an unexpected file response.");
    title = `Figma: ${parsed.data.name}`;
    notice = `Page list from ${parsed.data.name}, last modified ${parsed.data.lastModified}. Only page names are read at this depth; open the file in Figma for frames, layers and canvas content.`;
    for (const page of parsed.data.document.children ?? []) {
      if (outlineLines.length >= MAX_OUTLINE_NODES) break;
      outlineLines.push(`- [${page.type}] ${page.name.slice(0, 200)}`);
    }
  }
  const clipped = title.length > 300;
  const header = `${title.slice(0, 300)}\n\n${notice}\n\n`;
  const footer = "\n\n_Figma content was truncated to fit the read limit._";
  const available = 40_000 - header.length - footer.length;
  let body = outlineLines.join("\n") || "[This file has no readable pages.]";
  const truncated = clipped || body.length > available;
  if (body.length > available) body = body.slice(0, available);
  return {
    title: title.slice(0, 300),
    markdown: header + body + (truncated ? footer : ""),
    messageCount: 1,
    truncated,
  };
}
