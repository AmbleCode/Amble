import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { isKnowledgePath } from "@/features/knowledge-and-memory/project-memory/contracts/index";

export const DOCUMENT_MAX_BYTES = 64 * 1024;
export interface KnowledgePassage {
  path: string;
  revision: string;
  modifiedAt: string;
  line: number;
  text: string;
}
export interface KnowledgeSearch {
  passages: KnowledgePassage[];
  unavailable: string[];
  limited: boolean;
}
export type KnowledgeClient = Pick<DaemonClient, "readFile">;

export async function readKnowledgeDocument(client: KnowledgeClient, cwd: string, path: string) {
  if (!isKnowledgePath(path)) throw new Error("PROJECT_KNOWLEDGE_PATH_DENIED");
  const file = await client.readFile(cwd, path, undefined, DOCUMENT_MAX_BYTES);
  if (
    file.kind !== "text" ||
    file.size > DOCUMENT_MAX_BYTES ||
    file.bytes.length > DOCUMENT_MAX_BYTES
  )
    throw new Error("PROJECT_KNOWLEDGE_DOCUMENT_DENIED");
  if (!file.revision) throw new Error("PROJECT_KNOWLEDGE_REVISION_UNAVAILABLE");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
  return { text, revision: file.revision, modifiedAt: file.modifiedAt };
}

/** Literal, bounded local search. Selection never adds filesystem authority. */
export async function searchProjectKnowledge(
  client: KnowledgeClient,
  cwd: string,
  paths: readonly string[],
  query: string,
  isCurrent: () => boolean = () => true,
): Promise<KnowledgeSearch> {
  if (
    paths.length > 12 ||
    paths.some((path) => !isKnowledgePath(path)) ||
    !query.trim() ||
    query.length > 200
  )
    throw new Error("PROJECT_KNOWLEDGE_SEARCH_INVALID");
  const result: KnowledgeSearch = { passages: [], unavailable: [], limited: false };
  for (const path of paths) {
    if (!isCurrent()) break;
    try {
      const file = await readKnowledgeDocument(client, cwd, path);
      if (!isCurrent()) break;
      const lines = file.text.split(/\r?\n/);
      for (let index = 0; index < lines.length; index++) {
        const line = lines[index]!;
        const position = line.toLowerCase().indexOf(query.trim().toLowerCase());
        if (position < 0) continue;
        if (result.passages.length >= 30) {
          result.limited = true;
          break;
        }
        const start = Math.max(0, position - 200);
        result.passages.push({
          path,
          revision: file.revision,
          modifiedAt: file.modifiedAt,
          line: index + 1,
          text: line.slice(start, start + 1200),
        });
      }
    } catch {
      result.unavailable.push(path);
    }
    if (result.limited) break;
  }
  return result;
}
