export interface FigmaFileLink {
  fileKey: string;
  nodeId: string | null;
}

const FILE_KEY_PATTERN = /^[A-Za-z0-9]{10,64}$/u;
const NODE_ID_PATTERN = /^\d{1,12}-\d{1,12}$/u;

/** Figma design/file links; an optional `node-id` selects one frame or layer. */
export function parseFigmaFileLink(value: string): FigmaFileLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !(url.hostname === "figma.com" || url.hostname === "www.figma.com") ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const match = /^\/(?:file|design|board)\/([^/]+)(?:\/.*)?$/u.exec(
      url.pathname.replace(/\/+$/u, ""),
    );
    if (!match || !FILE_KEY_PATTERN.test(match[1]!)) return null;
    const nodeId = url.searchParams.get("node-id");
    if (nodeId !== null && !NODE_ID_PATTERN.test(nodeId)) return null;
    return { fileKey: match[1]!, nodeId };
  } catch {
    return null;
  }
}

/** The nodes endpoint takes the colon form; links carry the dash form. */
export function figmaApiNodeId(nodeId: string): string {
  return nodeId.replace("-", ":");
}
