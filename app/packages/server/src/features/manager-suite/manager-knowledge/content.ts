import { ManagerKnowledgeError, type ManagerExtractedPassages } from "./contracts.js";
import { decodeManagerDocument } from "./decode.js";
import { isManagerTextFormat, managerSourceFormat, managerSourceMaxBytes } from "./formats.js";
import { managerTextPassages } from "./passages.js";

/** Authorized bytes only. This grants no path access and shares the selected-knowledge decoder. */
export async function decodeManagerContent(
  bytes: Uint8Array,
  filename: string,
  signal: AbortSignal,
): Promise<ManagerExtractedPassages & { format: string }> {
  const format = managerSourceFormat(filename);
  if (!format || bytes.length > managerSourceMaxBytes(format))
    throw new ManagerKnowledgeError("unsupported");
  if (signal.aborted) throw new ManagerKnowledgeError("stale");
  const extracted = isManagerTextFormat(format)
    ? managerTextPassages(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
    : await decodeManagerDocument(bytes, filename, format, signal);
  if (signal.aborted) throw new ManagerKnowledgeError("stale");
  return { ...extracted, format };
}
