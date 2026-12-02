import type { Command } from "commander";
import type { ListResult, OutputSchema } from "../../output/index.js";
import {
  assertFilesSearchSupported,
  connectFilesClient,
  parseFilesLimit,
  resolveFilesCwd,
  toFilesCommandError,
  type FilesCommandOptions,
} from "./shared.js";

export interface FilesGrepRow {
  path: string;
  line: number | null;
  column: number | null;
  preview: string;
}

/** One `files.search.response` match. */
export interface FilesSearchMatch {
  path: string;
  line?: number;
  column?: number;
  preview?: string;
}

/** Schema for `files grep` output. */
export const filesGrepSchema: OutputSchema<FilesGrepRow> = {
  idField: "path",
  columns: [
    { header: "PATH", field: "path", width: 60 },
    { header: "LINE", field: (row) => (row.line === null ? "-" : String(row.line)), width: 8 },
    { header: "COL", field: (row) => (row.column === null ? "-" : String(row.column)), width: 8 },
    { header: "PREVIEW", field: "preview", width: 60 },
  ],
};

export interface FilesGrepOptions extends FilesCommandOptions {
  cwd?: string;
  workspace?: string;
  limit?: string;
  scope?: string;
  case?: boolean;
  word?: boolean;
  regex?: boolean;
}

export function mapSearchMatches(matches: readonly FilesSearchMatch[]): FilesGrepRow[] {
  return matches.map((match) => ({
    path: match.path,
    line: match.line ?? null,
    column: match.column ?? null,
    preview: match.preview ?? "",
  }));
}

export async function runGrepCommand(
  query: string,
  options: FilesGrepOptions,
  _command: Command,
): Promise<ListResult<FilesGrepRow>> {
  const client = await connectFilesClient(options.daemonTarget);
  try {
    assertFilesSearchSupported(client.getLastServerInfoMessage()?.features);
    const cwd = await resolveFilesCwd(client, options);
    const payload = await client.searchFiles({
      cwd,
      query,
      mode: "text",
      matchCase: options.case === true,
      wholeWord: options.word === true,
      regex: options.regex === true,
      ...(options.scope ? { scope: options.scope } : {}),
      limit: parseFilesLimit(options.limit),
    });
    return { type: "list", data: mapSearchMatches(payload.results), schema: filesGrepSchema };
  } catch (error) {
    throw toFilesCommandError("FILES_GREP_FAILED", "search file contents", error);
  } finally {
    await client.close().catch(() => {});
  }
}
