// The laptop's typed file operations and shell command runner. No folder jail, no command
// allowlist; cancellation and timeouts kill the entire command process tree.
import { spawn } from "node:child_process";
import { mkdir, open, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { CrossHostComputerOperation } from "@getpaseo/protocol/cross-host-computer";

export const MAX_READ_BYTES = 512 * 1024;
export const MAX_COMMAND_OUTPUT_BYTES = 1024 * 1024;
export const MAX_SEARCH_FILES = 2000;
export const MAX_SEARCH_MATCHES = 100;
export const MAX_LIST_ENTRIES = 1000;
export const DEFAULT_COMMAND_TIMEOUT_MS = 120_000;

export class OperationAbortedError extends Error {
  constructor() {
    super("The operation was stopped.");
    this.name = "OperationAbortedError";
  }
}

function checkSignal(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new OperationAbortedError();
}

export function expandWorkPath(raw: string): string {
  const value = raw.trim();
  if (!value) throw new Error("Path is required");
  if (value.includes("\0")) throw new Error("Path is invalid");
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return path.join(homedir(), value.slice(2));
  }
  if (!path.isAbsolute(value)) throw new Error("Use an absolute or ~/ path");
  return path.resolve(value);
}

async function readFileBounded(
  file: string,
  limit: number,
): Promise<{ content: string; truncated: boolean; size: number }> {
  const info = await stat(file);
  if (!info.isFile()) throw new Error("Not a regular file");
  const handle = await open(file, "r");
  try {
    const length = Math.min(info.size, limit);
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return {
      content: buffer.subarray(0, bytesRead).toString("utf8"),
      truncated: info.size > limit,
      size: info.size,
    };
  } finally {
    await handle.close();
  }
}

async function searchTextFile(
  full: string,
  needle: string,
  caseSensitive: boolean,
  matches: Array<{ path: string; line: number; text: string }>,
): Promise<boolean> {
  let text: string;
  try {
    const info = await stat(full);
    if (info.size === 0 || info.size > 1024 * 1024) return false;
    const bytes = await readFile(full);
    if (bytes.includes(0)) return false;
    text = bytes.toString("utf8");
  } catch {
    return false;
  }
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const haystack = caseSensitive ? line : line.toLowerCase();
    if (!haystack.includes(needle)) continue;
    matches.push({
      path: full,
      line: index + 1,
      text: line.length > 300 ? `${line.slice(0, 300)}…` : line,
    });
    if (matches.length >= MAX_SEARCH_MATCHES) return true;
  }
  return false;
}

async function searchFiles(
  root: string,
  query: string,
  caseSensitive: boolean,
  signal: AbortSignal | undefined,
): Promise<{ matches: Array<{ path: string; line: number; text: string }>; truncated: boolean }> {
  const needle = caseSensitive ? query : query.toLowerCase();
  const matches: Array<{ path: string; line: number; text: string }> = [];
  let visited = 0;
  let truncated = false;
  const stack: string[] = [root];
  while (stack.length > 0 && !truncated) {
    checkSignal(signal);
    const dir = stack.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      checkSignal(signal);
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (!entry.isFile()) continue;
      visited += 1;
      if (visited > MAX_SEARCH_FILES) {
        truncated = true;
        break;
      }
      if (await searchTextFile(full, needle, caseSensitive, matches)) {
        truncated = true;
        break;
      }
    }
  }
  return { matches, truncated };
}

function killProcessTree(pid: number | undefined, platform: NodeJS.Platform): void {
  if (!pid) return;
  if (platform === "win32") {
    try {
      const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
      killer.on("error", () => {});
    } catch {
      // The child may already have exited.
    }
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // The child may already have exited.
    }
  }
}

function appendTail(current: string, chunk: string, max: number): { text: string; cut: boolean } {
  const next = current + chunk;
  if (next.length <= max) return { text: next, cut: false };
  return { text: next.slice(next.length - max), cut: true };
}

export async function runShellCommand(input: {
  command: string;
  cwd: string;
  timeoutMs: number;
  signal?: AbortSignal;
  platform?: NodeJS.Platform;
}): Promise<{
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  truncated: boolean;
}> {
  checkSignal(input.signal);
  const platform = input.platform ?? process.platform;
  const cwd = await stat(input.cwd).then(
    (info) => {
      if (!info.isDirectory()) throw new Error("cwd is not a directory");
      return input.cwd;
    },
    () => {
      throw new Error("cwd does not exist");
    },
  );
  return await new Promise((resolve, reject) => {
    const child = spawn(input.command, [], {
      cwd,
      shell: true,
      detached: platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let truncated = false;
    let timedOut = false;
    let settled = false;
    let aborted = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      if (settled) return;
      aborted = true;
      killProcessTree(child.pid, platform);
    };
    const onAbort = () => stop();
    input.signal?.addEventListener("abort", onAbort, { once: true });
    if (input.signal?.aborted) stop();
    timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child.pid, platform);
    }, input.timeoutMs);
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      input.signal?.removeEventListener("abort", onAbort);
    };
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      const next = appendTail(stdout, chunk, MAX_COMMAND_OUTPUT_BYTES);
      stdout = next.text;
      if (next.cut) truncated = true;
    });
    child.stderr?.on("data", (chunk: string) => {
      const next = appendTail(stderr, chunk, MAX_COMMAND_OUTPUT_BYTES);
      stderr = next.text;
      if (next.cut) truncated = true;
    });
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (aborted) {
        reject(new OperationAbortedError());
        return;
      }
      resolve({ exitCode: code, stdout, stderr, timedOut, truncated });
    });
  });
}

async function editFileOperation(
  rawPath: string,
  oldText: string,
  newText: string,
): Promise<{ path: string; replacements: number }> {
  const file = expandWorkPath(rawPath);
  const info = await stat(file);
  if (!info.isFile()) throw new Error("Not a regular file");
  if (info.size > 2 * 1024 * 1024) throw new Error("File is too large to edit");
  const content = await readFile(file, "utf8");
  const first = content.indexOf(oldText);
  if (first < 0) throw new Error("oldText was not found");
  if (content.indexOf(oldText, first + 1) >= 0) {
    throw new Error("oldText occurs more than once");
  }
  const next = content.slice(0, first) + newText + content.slice(first + oldText.length);
  await writeFile(file, next, "utf8");
  return { path: file, replacements: 1 };
}

async function listFilesOperation(
  rawPath: string,
  signal: AbortSignal | undefined,
): Promise<{
  path: string;
  entries: Array<{ name: string; kind: string; size?: number }>;
  truncated: boolean;
}> {
  const dir = expandWorkPath(rawPath);
  const info = await stat(dir);
  if (!info.isDirectory()) throw new Error("Not a directory");
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const listed = [];
  for (const entry of entries.slice(0, MAX_LIST_ENTRIES)) {
    checkSignal(signal);
    const full = path.join(dir, entry.name);
    let size: number | undefined;
    if (entry.isFile()) {
      try {
        size = (await stat(full)).size;
      } catch {
        size = undefined;
      }
    }
    listed.push({
      name: entry.name,
      kind: entry.isDirectory() ? "directory" : entry.isFile() ? "file" : "other",
      ...(size !== undefined ? { size } : {}),
    });
  }
  return { path: dir, entries: listed, truncated: entries.length > MAX_LIST_ENTRIES };
}

/** Runs one typed request locally and returns its JSON-serializable output. */
export async function runWorkOperation(
  operation: CrossHostComputerOperation,
  options: { signal?: AbortSignal; platform?: NodeJS.Platform } = {},
): Promise<unknown> {
  checkSignal(options.signal);
  switch (operation.kind) {
    case "read_file": {
      const file = expandWorkPath(operation.path);
      const read = await readFileBounded(file, MAX_READ_BYTES);
      return { path: file, ...read };
    }
    case "write_file": {
      const file = expandWorkPath(operation.path);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, operation.content, "utf8");
      return { path: file, bytesWritten: Buffer.byteLength(operation.content, "utf8") };
    }
    case "edit_file":
      return editFileOperation(operation.path, operation.oldText, operation.newText);
    case "list_files":
      return listFilesOperation(operation.path, options.signal);
    case "search_files": {
      const dir = expandWorkPath(operation.path);
      const info = await stat(dir);
      if (!info.isDirectory()) throw new Error("Not a directory");
      const found = await searchFiles(
        dir,
        operation.query,
        operation.caseSensitive === true,
        options.signal,
      );
      return { path: dir, ...found };
    }
    case "run_command": {
      const cwd = expandWorkPath(operation.cwd ?? "~");
      return runShellCommand({
        command: operation.command,
        cwd,
        timeoutMs: operation.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS,
        ...(options.signal ? { signal: options.signal } : {}),
        ...(options.platform ? { platform: options.platform } : {}),
      });
    }
  }
}
