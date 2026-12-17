import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OperationAbortedError, runShellCommand, runWorkOperation } from "./runner";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function tempDir() {
  const root = await mkdtemp(path.join(tmpdir(), "amble-work-runner-"));
  roots.push(root);
  return root;
}

const quote = (value: string) => `"${value}"`;

describe("work runner file operations", () => {
  it("reads, writes, edits, lists and searches", async () => {
    const root = await tempDir();
    const file = path.join(root, "notes with space-ä.txt");
    const written = await runWorkOperation({
      kind: "write_file",
      path: file,
      content: "hello world",
    });
    expect(written).toMatchObject({ path: file, bytesWritten: 11 });
    expect(await readFile(file, "utf8")).toBe("hello world");
    expect(await runWorkOperation({ kind: "read_file", path: file })).toMatchObject({
      content: "hello world",
      truncated: false,
      size: 11,
    });
    expect(
      await runWorkOperation({ kind: "edit_file", path: file, oldText: "world", newText: "there" }),
    ).toMatchObject({ replacements: 1 });
    expect(await readFile(file, "utf8")).toBe("hello there");
    await expect(
      runWorkOperation({ kind: "edit_file", path: file, oldText: "missing", newText: "x" }),
    ).rejects.toThrow("oldText was not found");
    await expect(
      runWorkOperation({ kind: "edit_file", path: file, oldText: "e", newText: "E" }),
    ).rejects.toThrow("oldText occurs more than once");
    await mkdir(path.join(root, "sub"));
    await writeFile(path.join(root, "sub", "found.txt"), "needle line\nsecond needle\n");
    const listed = (await runWorkOperation({ kind: "list_files", path: root })) as {
      entries: Array<{ name: string; kind: string }>;
    };
    expect(listed.entries.map((entry) => entry.name)).toEqual(
      expect.arrayContaining(["notes with space-ä.txt", "sub"]),
    );
    const searched = (await runWorkOperation({
      kind: "search_files",
      path: root,
      query: "needle",
    })) as { matches: Array<{ line: number }>; truncated: boolean };
    expect(searched.matches).toHaveLength(2);
    expect(searched.matches[1]?.line).toBe(2);
  });

  it("rejects relative paths and truncates large reads", async () => {
    await expect(runWorkOperation({ kind: "read_file", path: "relative.txt" })).rejects.toThrow(
      "absolute or ~/",
    );
    const root = await tempDir();
    const file = path.join(root, "large.txt");
    await writeFile(file, "x".repeat(600 * 1024));
    const read = (await runWorkOperation({ kind: "read_file", path: file })) as {
      content: string;
      truncated: boolean;
      size: number;
    };
    expect(read.truncated).toBe(true);
    expect(read.size).toBe(600 * 1024);
    expect(read.content.length).toBe(512 * 1024);
  });
});

describe("work runner shell command", () => {
  it.skipIf(process.platform !== "win32")("runs cmd commands on Windows", async () => {
    const root = await tempDir();
    const result = await runWorkOperation({
      kind: "run_command",
      command: "echo hello",
      cwd: root,
    });
    expect(result).toMatchObject({ exitCode: 0, timedOut: false });
    expect((result as { stdout: string }).stdout).toContain("hello");
  });

  it.skipIf(process.platform === "win32")("runs sh commands on macOS and Linux", async () => {
    const root = await tempDir();
    const result = await runWorkOperation({
      kind: "run_command",
      command: "printf hello",
      cwd: root,
    });
    expect(result).toMatchObject({ exitCode: 0, timedOut: false, stdout: "hello" });
  });

  it("stops a command on timeout and reports it", async () => {
    const root = await tempDir();
    const command = `${quote(process.execPath)} -e "setTimeout(() => {}, 10000)"`;
    const started = Date.now();
    const result = await runShellCommand({
      command,
      cwd: root,
      timeoutMs: 200,
    });
    expect(result.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("kills a command when aborted", async () => {
    const root = await tempDir();
    const controller = new AbortController();
    const command = `${quote(process.execPath)} -e "setTimeout(() => {}, 10000)"`;
    const running = runShellCommand({
      command,
      cwd: root,
      timeoutMs: 10_000,
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 100);
    await expect(running).rejects.toBeInstanceOf(OperationAbortedError);
  });
});
