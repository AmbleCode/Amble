import type { Command } from "commander";
import type { ListResult, OutputSchema } from "../../output/index.js";
import {
  connectFilesClient,
  parseFilesLimit,
  resolveFilesCwd,
  toFilesCommandError,
  type FilesCommandOptions,
} from "./shared.js";

export interface FilesFindRow {
  path: string;
  kind: "file" | "directory";
}

/** One entry from `directory_suggestions_response`. */
export interface DirectorySuggestionEntry {
  path: string;
  kind: "file" | "directory";
}

/** Schema for `files find` output. */
export const filesFindSchema: OutputSchema<FilesFindRow> = {
  idField: "path",
  columns: [
    { header: "PATH", field: "path", width: 80 },
    { header: "KIND", field: "kind", width: 10 },
  ],
};

export interface FilesFindOptions extends FilesCommandOptions {
  cwd?: string;
  workspace?: string;
  limit?: string;
  dirs?: boolean;
  match?: string;
}

export function mapSuggestionEntries(entries: readonly DirectorySuggestionEntry[]): FilesFindRow[] {
  return entries.map((entry) => ({ path: entry.path, kind: entry.kind }));
}

export async function runFindCommand(
  query: string,
  options: FilesFindOptions,
  _command: Command,
): Promise<ListResult<FilesFindRow>> {
  const client = await connectFilesClient(options.daemonTarget);
  try {
    const cwd = await resolveFilesCwd(client, options);
    const payload = await client.getDirectorySuggestions({
      query,
      cwd,
      includeFiles: true,
      includeDirectories: options.dirs === true,
      matchMode: options.match === "suffix" ? "suffix" : "fuzzy",
      limit: parseFilesLimit(options.limit),
    });
    if (payload.error) throw new Error(payload.error);
    return { type: "list", data: mapSuggestionEntries(payload.entries), schema: filesFindSchema };
  } catch (error) {
    throw toFilesCommandError("FILES_FIND_FAILED", "search files", error);
  } finally {
    await client.close().catch(() => {});
  }
}
