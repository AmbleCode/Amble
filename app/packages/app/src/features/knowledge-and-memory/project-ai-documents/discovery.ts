import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { discoverProjectConfiguration } from "@/features/navigation/migration-compatibility";

export type DocumentClient = Pick<DaemonClient, "listDirectory"> & {
  searchFiles(
    input: Parameters<DaemonClient["searchFiles"]>[0],
  ): Promise<
    Pick<
      Awaited<ReturnType<DaemonClient["searchFiles"]>>,
      "results" | "scanned" | "skipped" | "truncated"
    >
  >;
};
export interface DocumentInventory {
  paths: string[];
  limited: boolean;
  unavailable: boolean;
}

// Filename search only. Contents stay with the authorized file editor.
const DOCUMENT_QUERY =
  "(^|/)((agents(\\.override)?|claude(\\.local)?|gemini|copilot-instructions)\\.md|\\.(cursor|windsurf|cline)rules)$|(^|/)\\.(claude|agents|codex|opencode|cursor|github|windsurf|clinerules)/.*\\.mdc?$";

export function isAiDocument(path: string): boolean {
  if (
    !path ||
    path.startsWith("/") ||
    /[\\:\p{Cc}]/u.test(path) ||
    path.split("/").some((part) => !part || part === "." || part === "..")
  )
    return false;
  return (
    /(?:^|\/)(?:agents(?:\.override)?\.md|claude(?:\.local)?\.md|gemini\.md|\.(?:cursor|windsurf|cline)rules|copilot-instructions\.md)$/i.test(
      path,
    ) ||
    /(?:^|\/)\.(?:claude|agents|codex|opencode|cursor|windsurf)\/(?:rules|skills|commands|agents|workflows)\/.+\.(?:md|mdc)$/i.test(
      path,
    ) ||
    /(?:^|\/)\.clinerules\/.+\.md$/i.test(path) ||
    /(?:^|\/)\.github\/(?:instructions|prompts|agents)\/.+\.(?:md|mdc)$/i.test(path)
  );
}

export async function discoverAiDocuments(
  client: DocumentClient,
  cwd: string,
  isCurrent: () => boolean,
): Promise<DocumentInventory | null> {
  // The existing inventory also finds local/ignored instruction files in known
  // agent folders. Search adds nested project instructions using Files' policy.
  const known = await discoverProjectConfiguration(client, cwd, isCurrent);
  if (!known || !isCurrent()) return null;
  const paths = new Set(
    known.files.filter((file) => isAiDocument(file.path)).map((file) => file.path),
  );
  let limited = known.limited;
  let unavailable = known.issues.length > 0;
  try {
    const result = await client.searchFiles({
      cwd,
      query: DOCUMENT_QUERY,
      mode: "files",
      regex: true,
      matchCase: false,
      wholeWord: false,
      limit: 250,
    });
    if (!isCurrent()) return null;
    for (const file of result.results) if (isAiDocument(file.path)) paths.add(file.path);
    limited ||= result.truncated || result.skipped > 0;
  } catch {
    if (!isCurrent()) return null;
    unavailable = true;
  }
  return {
    paths: [...paths].sort((a, b) => {
      const depth = a.split("/").length - b.split("/").length;
      return depth || a.localeCompare(b);
    }),
    limited,
    unavailable,
  };
}
