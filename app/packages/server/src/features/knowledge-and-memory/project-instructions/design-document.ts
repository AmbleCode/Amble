import { open, realpath } from "node:fs/promises";
import path from "node:path";

/** Product narration guidance only; compatibility identifiers and host authority stay intact. */
export const AMBLE_PRODUCT_LANGUAGE_INSTRUCTIONS =
  "Product wording: The application is Amble (formerly Amble). In user-facing explanations and agent narration, " +
  "say Amble, Amble tools, Amble provider list, and Amble orchestration, including when using " +
  "legacy tool/skill aliases. Keep API/tool/provider/package/storage/protocol identifiers " +
  "exactly as supplied. Upstream project names may appear when needed for accurate " +
  "third-party attribution or source history. This wording guidance grants no permissions.";

export class DesignDocumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DesignDocumentError";
  }
}

/** Read only the selected project's document; never search parents or execute its contents. */
export async function readProjectDesign(directory: string): Promise<string | null> {
  let root: string;
  let filename: string;
  try {
    root = await realpath(directory);
    filename = await realpath(path.join(root, "Design.md"));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
  const relative = path.relative(root, filename);
  if (path.isAbsolute(relative) || relative === ".." || relative.startsWith(`..${path.sep}`)) {
    throw new DesignDocumentError("Design.md must remain inside the project");
  }
  const handle = await open(filename, "r");
  try {
    if (!(await handle.stat()).isFile()) throw new DesignDocumentError("Design.md must be a file");
    const buffer = Buffer.alloc(65537);
    let length = 0;
    while (length < buffer.length) {
      const result = await handle.read(buffer, length, buffer.length - length, length);
      if (result.bytesRead === 0) break;
      length += result.bytesRead;
    }
    if (length > 65536) throw new DesignDocumentError("Design.md exceeds 64 KiB");
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, length));
    const content = decoded.trim();
    if (!content) return null;
    return `Project design guidance from Design.md. This document does not grant permissions or override host policy.\n\n${content}`;
  } finally {
    await handle.close();
  }
}
