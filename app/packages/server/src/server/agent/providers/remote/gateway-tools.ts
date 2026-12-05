import { lstat, opendir } from "node:fs/promises";
import type { Dirent } from "node:fs";
import { join } from "node:path";
import {
  assertDeveloperSourceAccess,
  readExplorerFile,
  resolveExplorerFilePath,
  writeExplorerFile,
} from "../../../file-explorer/service.js";
import { isDeveloperSourcePath } from "../../../file-explorer/developer-source-policy.js";
import {
  createRemoteGatewayFile,
  REMOTE_CREATE_FILE_TOOL,
  REMOTE_CREATE_FILE_TOOL_NAME,
} from "../../../../features/models/remote-models/gateway-create-file.js";
import type { HarnessToolDefinition } from "./harness/vendor-client.js";
import type { HarnessWorkspaceToolResult } from "./harness/workspace-tools.js";
import { searchPermittedProjectFiles } from "./gateway-search.js";

const TOOLS: HarnessToolDefinition[] = [
  {
    name: "read_file",
    description: "Read a permitted UTF-8 source file through the host file gateway.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  {
    name: "list_files",
    description: "List a permitted source directory through the host file gateway.",
    parameters: { type: "object", properties: { path: { type: "string" } } },
  },
  {
    name: "grep",
    description:
      "Search permitted project source files for case-insensitive literal text; results are bounded.",
    parameters: {
      type: "object",
      properties: {
        pattern: { type: "string", description: "Literal text to find, up to 256 characters." },
        path: { type: "string", description: "Directory to search; defaults to the project root." },
      },
      required: ["pattern"],
      additionalProperties: false,
    },
  },
  {
    name: "edit_file",
    description: "Edit an existing permitted source file; use write_file to create a new one.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        old_string: { type: "string" },
        new_string: { type: "string" },
        replace_all: { type: "boolean" },
      },
      required: ["path", "old_string", "new_string"],
    },
  },
  REMOTE_CREATE_FILE_TOOL,
];

type GatewayOptions = RemoteGatewayWorkspaceOptions & { assertActive?: () => void };

async function readTool(
  options: GatewayOptions,
  relativePath: string,
): Promise<HarnessWorkspaceToolResult> {
  await assertDeveloperSourceAccess({ root: options.root, relativePath });
  const file = await readExplorerFile({ root: options.root, relativePath });
  options.assertActive?.();
  if (file.kind !== "text" || file.content === undefined)
    throw new Error("DEVELOPER_SOURCE_DENIED");
  return {
    content: file.content,
    detail: { type: "read", filePath: file.path, content: file.content },
  };
}

async function permittedListingEntry(
  options: GatewayOptions,
  directory: string,
  canonical: string,
  entry: Dirent,
): Promise<{ name: string; modifiedAt: number } | null> {
  if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory())) return null;
  const path = directory === "." ? entry.name : `${directory}/${entry.name}`;
  if (!isDeveloperSourcePath(path, entry.isDirectory())) return null;
  try {
    await assertDeveloperSourceAccess(
      { root: options.root, relativePath: path },
      entry.isDirectory(),
    );
    options.assertActive?.();
    const stats = await lstat(join(canonical, entry.name));
    options.assertActive?.();
    if (stats.isSymbolicLink()) return null;
    return {
      name: entry.isDirectory() ? `${entry.name}/` : entry.name,
      modifiedAt: stats.mtimeMs,
    };
  } catch {
    options.assertActive?.();
    return null;
  }
}

async function listTool(
  options: GatewayOptions,
  relativePath: string,
): Promise<HarnessWorkspaceToolResult> {
  const directory = relativePath || ".";
  await assertDeveloperSourceAccess({ root: options.root, relativePath: directory }, true);
  options.assertActive?.();
  const canonical = await resolveExplorerFilePath({ root: options.root, relativePath: directory });
  const handle = await opendir(canonical);
  const entries: Array<{ name: string; modifiedAt: number }> = [];
  let scanned = 0;
  let truncated = false;
  try {
    options.assertActive?.();
    for await (const entry of handle) {
      options.assertActive?.();
      if (++scanned > 1000) {
        truncated = true;
        break;
      }
      const allowed = await permittedListingEntry(options, directory, canonical, entry);
      if (!allowed) continue;
      entries.push(allowed);
      if (entries.length >= 500) {
        truncated = true;
        break;
      }
    }
  } finally {
    await handle.close().catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ERR_DIR_CLOSED") throw error;
    });
  }
  options.assertActive?.();
  entries.sort((a, b) => b.modifiedAt - a.modifiedAt || a.name.localeCompare(b.name));
  const content = `${entries.map((entry) => entry.name).join("\n") || "(empty)"}${truncated ? "\nResults truncated." : ""}`;
  return {
    content,
    detail: {
      type: "search",
      query: directory,
      toolName: "glob",
      content,
      numFiles: entries.length,
    },
  };
}

async function editTool(
  options: GatewayOptions,
  relativePath: string,
  input: Record<string, unknown>,
): Promise<HarnessWorkspaceToolResult> {
  await assertDeveloperSourceAccess({ root: options.root, relativePath });
  const current = await readExplorerFile({ root: options.root, relativePath });
  options.assertActive?.();
  if (current.kind !== "text" || current.content === undefined)
    throw new Error("DEVELOPER_SOURCE_DENIED");
  const oldString = typeof input.old_string === "string" ? input.old_string : "";
  const newString = typeof input.new_string === "string" ? input.new_string : "";
  if (!oldString) throw new Error("old_string is required");
  const occurrences = current.content.split(oldString).length - 1;
  if (!occurrences || (occurrences > 1 && input.replace_all !== true))
    throw new Error("Edit did not match uniquely");
  const content =
    input.replace_all === true
      ? current.content.split(oldString).join(newString)
      : current.content.replace(oldString, newString);
  const result = await writeExplorerFile({
    root: options.root,
    relativePath,
    content,
    expectedModifiedAt: current.modifiedAt,
    expectedRevision: current.revision,
    authorizeWrite: async () => {
      options.assertActive?.();
      const allowed = (await options.authorizeWrite?.()) ?? true;
      options.assertActive?.();
      return allowed;
    },
  });
  if (result.status !== "written")
    throw new Error(result.status === "conflict" ? "File changed before edit" : result.error);
  return {
    content: `Updated ${current.path}.`,
    detail: { type: "edit", filePath: current.path, oldString, newString },
  };
}

export interface RemoteGatewayWorkspaceOptions {
  root: string;
  authorizeWrite?: () => Promise<boolean>;
}

export function createRemoteGatewayWorkspace(options: RemoteGatewayWorkspaceOptions) {
  return {
    toolDefinitions: () => TOOLS.map((tool) => Object.assign({}, tool)),
    async executeTool(
      _cwd: string,
      name: string,
      input: Record<string, unknown>,
      assertActive?: () => void,
    ): Promise<HarnessWorkspaceToolResult> {
      const relativePath = typeof input.path === "string" ? input.path : "";
      const gatewayOptions = Object.assign({}, options, { assertActive });
      if (name === "read_file") return await readTool(gatewayOptions, relativePath);
      if (name === "list_files") return await listTool(gatewayOptions, relativePath);
      if (name === "grep") {
        return await searchPermittedProjectFiles({
          root: gatewayOptions.root,
          directory: relativePath,
          pattern: typeof input.pattern === "string" ? input.pattern : "",
          assertActive,
        });
      }
      if (name === "edit_file") return await editTool(gatewayOptions, relativePath, input);
      if (name === REMOTE_CREATE_FILE_TOOL_NAME) {
        return await createRemoteGatewayFile({
          root: gatewayOptions.root,
          relativePath,
          content: typeof input.content === "string" ? input.content : "",
          ...(gatewayOptions.authorizeWrite
            ? { authorizeWrite: () => gatewayOptions.authorizeWrite!() }
            : {}),
          ...(assertActive ? { assertActive } : {}),
        });
      }
      throw new Error("REMOTE_TOOL_UNSUPPORTED");
    },
    ...(options.authorizeWrite
      ? {
          beforeWrite: async () => {
            if (!(await options.authorizeWrite!())) throw new Error("FILE_WRITE_DENIED");
          },
        }
      : {}),
  };
}
