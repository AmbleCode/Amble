import path from "node:path";

import type { SandboxContainer, SandboxManager } from "./manager.js";

/**
 * File and shell tools that run inside the sandbox container instead of on this computer.
 * Names and result shapes match the workspace tools of the Amble AI harness, so the session
 * and the app render them the same way. Every path is resolved against the container's
 * mounted folders; anything else is refused before a command runs.
 */

export const SANDBOX_EXEC_TOOL = "sandbox_exec";

const MAX_FILE_BYTES = 512 * 1024;
const MAX_LIST_ENTRIES = 500;
const MAX_GREP_MATCHES = 200;
const DEFAULT_READ_LIMIT = 400;
const FILE_TIMEOUT_MS = 30_000;
const EXEC_DEFAULT_TIMEOUT_MS = 120_000;
const EXEC_MAX_TIMEOUT_MS = 600_000;
const EXEC_OUTPUT_LIMIT = 64 * 1024;

export interface SandboxToolResult {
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

export interface SandboxToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export function sandboxExecToolDefinition(): SandboxToolDefinition {
  return {
    name: SANDBOX_EXEC_TOOL,
    description:
      "Run a shell command inside this agent's sandbox container (not on the person's computer). Requires approval. The working folder is the sandbox workspace. Returns combined output and the exit code.",
    parameters: {
      type: "object",
      properties: {
        command: { type: "string", description: "Shell command, run with sh -lc." },
        timeout_seconds: {
          type: "number",
          description: "Seconds before the command is stopped. Default 120, at most 600.",
        },
      },
      required: ["command"],
      additionalProperties: false,
    },
  };
}

function readString(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key];
  return typeof value === "string" ? value : undefined;
}

/** Resolves a model-given path inside the container's mounted folders, or throws. */
export function resolveContainerPath(
  container: Pick<SandboxContainer["spec"], "workdir" | "roots">,
  input: unknown,
): string {
  if (typeof input !== "string" || input.trim().length === 0) {
    throw new Error("A non-empty path is required.");
  }
  const target = path.posix.resolve(container.workdir, input.replace(/\\/g, "/"));
  const inside = container.roots.some((root) => target === root || target.startsWith(`${root}/`));
  if (!inside) throw new Error(`Path is outside the sandbox folders: ${input}`);
  return target;
}

function display(container: SandboxContainer["spec"], target: string): string {
  const rel = path.posix.relative(container.workdir, target);
  if (rel.length === 0) return ".";
  return rel.startsWith("..") ? target : rel;
}

function bound(output: string): string {
  return output.length > EXEC_OUTPUT_LIMIT
    ? `${output.slice(0, EXEC_OUTPUT_LIMIT)}\n… output cut at ${EXEC_OUTPUT_LIMIT} characters.`
    : output;
}

export function createSandboxToolExecutor(input: {
  manager: SandboxManager;
  /** Resolves (creating if needed) this session's container. Throws when it is unavailable. */
  container: () => Promise<SandboxContainer>;
}) {
  const { manager } = input;

  async function readText(container: SandboxContainer, target: string): Promise<string> {
    const result = await manager.exec(container, 'head -c "$2" -- "$1"', {
      args: [target, String(MAX_FILE_BYTES + 1)],
      timeoutMs: FILE_TIMEOUT_MS,
      maxBuffer: MAX_FILE_BYTES * 4,
    });
    if (result.exitCode !== 0) throw new Error("File could not be read in the sandbox.");
    if (result.stdout.length > MAX_FILE_BYTES || result.stdout.includes("\u0000")) {
      throw new Error("File is not readable text or exceeds the size limit.");
    }
    return result.stdout;
  }

  async function writeText(
    container: SandboxContainer,
    target: string,
    content: string,
  ): Promise<void> {
    const result = await manager.exec(container, 'mkdir -p -- "$(dirname -- "$1")" && cat > "$1"', {
      args: [target],
      input: content,
      timeoutMs: FILE_TIMEOUT_MS,
    });
    if (result.exitCode !== 0) throw new Error("File could not be written in the sandbox.");
  }

  function refuseReadOnly(container: SandboxContainer, target: string): void {
    if (container.spec.readOnlyWorkspace && target.startsWith("/agent")) {
      throw new Error("The agent workspace is read-only in this sandbox.");
    }
  }

  async function readFileTool(
    container: SandboxContainer,
    args: Record<string, unknown>,
  ): Promise<SandboxToolResult> {
    const spec = container.spec;
    const target = resolveContainerPath(spec, args.path);
    const text = await readText(container, target);
    const lines = text.split("\n");
    const offset = Math.max(1, Math.floor(Number(args.offset) || 1));
    const limit = Math.min(2000, Math.max(1, Math.floor(Number(args.limit) || DEFAULT_READ_LIMIT)));
    const slice = lines.slice(offset - 1, offset - 1 + limit);
    const numbered = slice.map((line, index) => `${offset + index}\t${line}`).join("\n");
    const truncated = offset - 1 + limit < lines.length;
    return {
      content: truncated
        ? `${numbered}\n… ${lines.length - (offset - 1 + limit)} more lines; re-read with offset=${offset + limit}.`
        : numbered,
      detail: {
        type: "read",
        filePath: display(spec, target),
        content: slice.join("\n"),
        offset,
        limit,
      },
    };
  }
  async function listFilesTool(
    container: SandboxContainer,
    args: Record<string, unknown>,
  ): Promise<SandboxToolResult> {
    const spec = container.spec;
    const target = resolveContainerPath(spec, args.path ?? ".");
    const result = await manager.exec(container, 'ls -1Ap -- "$1"', {
      args: [target],
      timeoutMs: FILE_TIMEOUT_MS,
    });
    if (result.exitCode !== 0) throw new Error("Folder could not be listed in the sandbox.");
    const entries = result.stdout.split("\n").filter(Boolean).slice(0, MAX_LIST_ENTRIES);
    const content = entries.join("\n") || "(empty)";
    return {
      content,
      detail: {
        type: "search",
        query: display(spec, target),
        toolName: "glob",
        content,
        filePaths: entries,
        numFiles: entries.length,
      },
    };
  }
  async function grepTool(
    container: SandboxContainer,
    args: Record<string, unknown>,
  ): Promise<SandboxToolResult> {
    const spec = container.spec;
    const pattern = readString(args, "pattern");
    if (!pattern) throw new Error("A regular expression pattern is required.");
    const target = resolveContainerPath(spec, args.path ?? ".");
    const result = await manager.exec(
      container,
      'grep -rnIE -m "$3" -e "$1" -- "$2" | head -n "$3"',
      { args: [pattern, target, String(MAX_GREP_MATCHES)], timeoutMs: FILE_TIMEOUT_MS },
    );
    const lines = result.stdout.split("\n").filter(Boolean);
    const content = lines.join("\n") || "No matches.";
    return {
      content,
      detail: {
        type: "search",
        query: pattern,
        toolName: "grep",
        content,
        numMatches: lines.length,
      },
    };
  }
  async function writeFileTool(
    container: SandboxContainer,
    args: Record<string, unknown>,
  ): Promise<SandboxToolResult> {
    const spec = container.spec;
    const target = resolveContainerPath(spec, args.path);
    refuseReadOnly(container, target);
    const content = readString(args, "content") ?? "";
    await writeText(container, target, content);
    return {
      content: `Wrote ${content.length} characters to ${display(spec, target)}.`,
      detail: { type: "write", filePath: display(spec, target), content },
    };
  }
  async function editFileTool(
    container: SandboxContainer,
    args: Record<string, unknown>,
  ): Promise<SandboxToolResult> {
    const spec = container.spec;
    const target = resolveContainerPath(spec, args.path);
    refuseReadOnly(container, target);
    const oldString = readString(args, "old_string");
    const newString = readString(args, "new_string");
    if (!oldString) throw new Error("old_string is required.");
    const text = await readText(container, target);
    const occurrences = text.split(oldString).length - 1;
    if (occurrences === 0) throw new Error("old_string was not found.");
    const replaceAll = args.replace_all === true;
    if (occurrences > 1 && !replaceAll) {
      throw new Error(
        `old_string occurs ${occurrences} times; add more context or set replace_all.`,
      );
    }
    const updated = replaceAll
      ? text.split(oldString).join(newString ?? "")
      : text.replace(oldString, () => newString ?? "");
    await writeText(container, target, updated);
    return {
      content: `Updated ${display(spec, target)} (${occurrences} replacement${occurrences === 1 ? "" : "s"}).`,
      detail: {
        type: "edit",
        filePath: display(spec, target),
        oldString,
        newString: newString ?? "",
      },
    };
  }
  async function execTool(
    container: SandboxContainer,
    args: Record<string, unknown>,
  ): Promise<SandboxToolResult> {
    const command = readString(args, "command");
    if (!command?.trim()) throw new Error("A command is required.");
    const seconds = Number(args.timeout_seconds);
    const timeoutMs =
      Number.isFinite(seconds) && seconds > 0
        ? Math.min(EXEC_MAX_TIMEOUT_MS, Math.floor(seconds * 1000))
        : EXEC_DEFAULT_TIMEOUT_MS;
    const result = await manager.exec(container, command, {
      login: true,
      timeoutMs,
      maxBuffer: EXEC_OUTPUT_LIMIT * 4,
    });
    const text = bound([result.stdout, result.stderr].filter((part) => part.length > 0).join("\n"));
    const content = `${text || "(no output)"}\n[exit code ${result.exitCode}]`;
    return {
      content,
      isError: result.exitCode !== 0,
      detail: { type: "plain_text", label: command, text: content },
    };
  }

  const tools: Record<string, typeof readFileTool> = {
    read_file: readFileTool,
    list_files: listFilesTool,
    grep: grepTool,
    write_file: writeFileTool,
    edit_file: editFileTool,
    [SANDBOX_EXEC_TOOL]: execTool,
  };

  async function execute(name: string, args: Record<string, unknown>): Promise<SandboxToolResult> {
    const tool = Object.hasOwn(tools, name) ? tools[name] : undefined;
    if (!tool) throw new Error(`Unknown sandbox tool: ${name}`);
    return tool(await input.container(), args);
  }

  return { execute };
}

export type SandboxToolExecutor = ReturnType<typeof createSandboxToolExecutor>;
