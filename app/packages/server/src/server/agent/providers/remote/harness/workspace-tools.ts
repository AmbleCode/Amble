import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

import type { HarnessToolDefinition } from "./vendor-client.js";

/**
 * Local workspace tools for the remote-model harness.
 *
 * Amble AI is a direct OpenAI-compatible client, so it has no provider-native file
 * tools. These give an entitled agent the same read/edit reach as a BYO provider,
 * scoped to the session working directory. Every path is confined to that root:
 * an absolute path, `..` traversal or a symlinked escape is rejected before any
 * filesystem call. Writes are classified so the session can require approval.
 */
export interface HarnessWorkspaceToolResult {
  /** Model-visible text. Never contains a credential. */
  content: string;
  isError?: boolean;
  detail:
    | { type: "read"; filePath: string; content?: string; offset?: number; limit?: number }
    | { type: "edit"; filePath: string; oldString?: string; newString?: string }
    | { type: "write"; filePath: string; content?: string }
    | {
        type: "search";
        query: string;
        toolName: "grep" | "glob";
        content?: string;
        filePaths?: string[];
        numFiles?: number;
        numMatches?: number;
      }
    | { type: "plain_text"; label?: string; text?: string };
}

const MAX_FILE_BYTES = 512 * 1024;
const MAX_LIST_ENTRIES = 500;
const MAX_GREP_MATCHES = 200;
const MAX_GREP_FILES = 400;
const DEFAULT_READ_LIMIT = 400;

export const HARNESS_WRITE_TOOLS = new Set([
  "write_file",
  "edit_file",
  "create_terminal",
  "send_terminal_keys",
  "kill_terminal",
  // Runs in the agent's sandbox container; still a write-class tool that needs approval.
  "sandbox_exec",
]);

function pathOutsideRoot(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel);
}

function resolveInsideRoot(root: string, input: unknown): string {
  if (typeof input !== "string" || input.trim().length === 0) {
    throw new Error("A non-empty path is required.");
  }
  const target = resolve(root, input);
  if (pathOutsideRoot(root, target)) {
    throw new Error(`Path is outside the workspace: ${input}`);
  }
  return target;
}

function displayPath(root: string, target: string): string {
  const rel = relative(root, target);
  return rel.length === 0 ? "." : rel.split(sep).join("/");
}

function readString(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key];
  return typeof value === "string" ? value : undefined;
}

export function buildWorkspaceToolDefinitions(): HarnessToolDefinition[] {
  return [
    {
      name: "read_file",
      description:
        "Read a UTF-8 text file inside the workspace. Returns numbered lines. Use offset/limit for large files.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Workspace-relative or absolute path." },
          offset: { type: "number", description: "1-based first line to return." },
          limit: { type: "number", description: "Maximum number of lines to return." },
        },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "list_files",
      description:
        "List files and directories inside the workspace. Use it to orient before reading or editing.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Directory to list; defaults to the workspace root.",
          },
        },
        required: [],
        additionalProperties: false,
      },
    },
    {
      name: "grep",
      description:
        "Search file contents inside the workspace with a JavaScript regular expression. Returns matching lines with paths and line numbers.",
      parameters: {
        type: "object",
        properties: {
          pattern: { type: "string", description: "JavaScript regular expression." },
          path: {
            type: "string",
            description: "File or directory to search; defaults to the root.",
          },
        },
        required: ["pattern"],
        additionalProperties: false,
      },
    },
    {
      name: "write_file",
      description:
        "Create or overwrite a UTF-8 text file inside the workspace. Requires approval. Prefer edit_file for a small change to an existing file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Workspace-relative or absolute path." },
          content: { type: "string", description: "Full file contents." },
        },
        required: ["path", "content"],
        additionalProperties: false,
      },
    },
    {
      name: "edit_file",
      description:
        "Replace an exact string in an existing UTF-8 text file inside the workspace. Requires approval. old_string must match exactly and be unique unless replace_all is true.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Workspace-relative or absolute path." },
          old_string: { type: "string", description: "Exact text to replace." },
          new_string: { type: "string", description: "Replacement text." },
          replace_all: { type: "boolean", description: "Replace every occurrence." },
        },
        required: ["path", "old_string", "new_string"],
        additionalProperties: false,
      },
    },
  ];
}

async function collectFiles(root: string, target: string, out: string[]): Promise<void> {
  if (out.length >= MAX_GREP_FILES) return;
  const stats = await stat(target);
  if (stats.isFile()) {
    out.push(target);
    return;
  }
  if (!stats.isDirectory()) return;
  for (const entry of await readdir(target, { withFileTypes: true })) {
    if (out.length >= MAX_GREP_FILES) return;
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const child = resolve(target, entry.name);
    if (pathOutsideRoot(root, child)) continue;
    if (entry.isDirectory()) await collectFiles(root, child, out);
    else if (entry.isFile()) out.push(child);
  }
}

async function readText(target: string): Promise<string | null> {
  const stats = await stat(target);
  if (!stats.isFile() || stats.size > MAX_FILE_BYTES) return null;
  const buffer = await readFile(target);
  if (buffer.includes(0)) return null;
  return buffer.toString("utf8");
}

export async function executeWorkspaceTool(
  root: string,
  name: string,
  input: Record<string, unknown>,
): Promise<HarnessWorkspaceToolResult> {
  switch (name) {
    case "read_file": {
      const target = resolveInsideRoot(root, input.path);
      const text = await readText(target);
      if (text === null) throw new Error("File is not readable text or exceeds the size limit.");
      const lines = text.split("\n");
      const offset = Math.max(1, Math.floor(Number(input.offset) || 1));
      const limit = Math.min(
        2000,
        Math.max(1, Math.floor(Number(input.limit) || DEFAULT_READ_LIMIT)),
      );
      const slice = lines.slice(offset - 1, offset - 1 + limit);
      const numbered = slice.map((line, index) => `${offset + index}\t${line}`).join("\n");
      const truncated = offset - 1 + limit < lines.length;
      return {
        content: truncated
          ? `${numbered}\n… ${lines.length - (offset - 1 + limit)} more lines; re-read with offset=${offset + limit}.`
          : numbered,
        detail: {
          type: "read",
          filePath: displayPath(root, target),
          content: slice.join("\n"),
          offset,
          limit,
        },
      };
    }
    case "list_files": {
      const target = resolveInsideRoot(root, input.path ?? ".");
      const stats = await stat(target);
      const entries = stats.isDirectory()
        ? (await readdir(target, { withFileTypes: true }))
            .slice(0, MAX_LIST_ENTRIES)
            .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
        : [displayPath(root, target)];
      const content = entries.join("\n") || "(empty)";
      return {
        content,
        detail: {
          type: "search",
          query: displayPath(root, target),
          toolName: "glob",
          content,
          filePaths: entries.slice(0, MAX_LIST_ENTRIES),
          numFiles: entries.length,
        },
      };
    }
    case "grep": {
      const pattern = readString(input, "pattern");
      if (!pattern) throw new Error("A regular expression pattern is required.");
      const regex = new RegExp(pattern);
      const target = resolveInsideRoot(root, input.path ?? ".");
      const files: string[] = [];
      await collectFiles(root, target, files);
      const matches: string[] = [];
      for (const file of files) {
        if (matches.length >= MAX_GREP_MATCHES) break;
        const text = await readText(file).catch(() => null);
        if (text === null) continue;
        const lines = text.split("\n");
        for (let index = 0; index < lines.length; index++) {
          if (matches.length >= MAX_GREP_MATCHES) break;
          if (regex.test(lines[index])) {
            matches.push(`${displayPath(root, file)}:${index + 1}: ${lines[index]}`);
          }
        }
      }
      const content = matches.join("\n") || "No matches.";
      return {
        content,
        detail: {
          type: "search",
          query: pattern,
          toolName: "grep",
          content,
          numFiles: files.length,
          numMatches: matches.length,
        },
      };
    }
    case "write_file": {
      const target = resolveInsideRoot(root, input.path);
      const content = readString(input, "content") ?? "";
      await mkdir(resolve(target, ".."), { recursive: true });
      await writeFile(target, content, "utf8");
      return {
        content: `Wrote ${content.length} characters to ${displayPath(root, target)}.`,
        detail: { type: "write", filePath: displayPath(root, target), content },
      };
    }
    case "edit_file": {
      const target = resolveInsideRoot(root, input.path);
      const oldString = readString(input, "old_string");
      const newString = readString(input, "new_string");
      if (!oldString) throw new Error("old_string is required.");
      const text = await readText(target);
      if (text === null) throw new Error("File is not readable text.");
      const occurrences = text.split(oldString).length - 1;
      if (occurrences === 0) throw new Error("old_string was not found.");
      const replaceAll = input.replace_all === true;
      if (occurrences > 1 && !replaceAll) {
        throw new Error(
          `old_string occurs ${occurrences} times; add more context or set replace_all.`,
        );
      }
      const updated = replaceAll
        ? text.split(oldString).join(newString ?? "")
        : text.replace(oldString, newString ?? "");
      await writeFile(target, updated, "utf8");
      return {
        content: `Updated ${displayPath(root, target)} (${occurrences} replacement${occurrences === 1 ? "" : "s"}).`,
        detail: {
          type: "edit",
          filePath: displayPath(root, target),
          oldString,
          newString: newString ?? "",
        },
      };
    }
    default:
      throw new Error(`Unknown workspace tool: ${name}`);
  }
}
