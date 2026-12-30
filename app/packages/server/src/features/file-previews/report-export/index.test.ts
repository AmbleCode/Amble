import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { exportMarkdownReport, type RunPython } from "./index.js";

let root: string;
beforeEach(async () => {
  root = await createTempDir("report-export-test-");
  await writeFile(path.join(root, "weekly.md"), "# Weekly\n");
});
afterEach(async () => {
  await removeTempDir(root);
});

const request = () => ({
  cwd: root,
  path: "weekly.md",
  content: "# Shown\n",
  format: "docx" as const,
});

function exit(stdout: string): Error {
  return Object.assign(new Error("exit 3"), { stdout });
}

describe("exportMarkdownReport", () => {
  test("writes beside the report and answers a workspace path", async () => {
    const calls: string[][] = [];
    const run: RunPython = async (_command, args) => {
      calls.push(args);
      if (args.includes("--preflight")) return { stdout: '{"unavailable_codes":{}}' };
      const out = args[args.indexOf("--out-dir") + 1]!;
      return {
        stdout: JSON.stringify({
          ok: true,
          outputs: { docx: { path: path.join(out, "weekly.docx") } },
        }),
      };
    };

    const result = await exportMarkdownReport(request(), { run, scriptDir: "/skill" });

    expect(result).toEqual({ path: "weekly-export/weekly.docx", error: null, detail: null });
    expect(calls[1]).toContain("--base-dir");
    expect(calls[1]![calls[1]!.indexOf("--base-dir") + 1]).toBe(root);
  });

  test("names what the computer is missing", async () => {
    const run: RunPython = async () => {
      throw exit('{"unavailable_codes":{"docx":"python_docx_missing"}}');
    };

    const result = await exportMarkdownReport(request(), { run, scriptDir: "/skill" });

    expect(result.error).toBe("python_docx_missing");
  });

  test("says Python is missing when no interpreter answers", async () => {
    const run: RunPython = async () => {
      throw new Error("ENOENT");
    };

    const result = await exportMarkdownReport(request(), { run, scriptDir: "/skill" });

    expect(result.error).toBe("python_missing");
  });

  test("passes on why the script refused the report", async () => {
    const run: RunPython = async (_command, args) => {
      if (args.includes("--preflight")) return { stdout: '{"unavailable_codes":{}}' };
      throw exit('{"ok":false,"error":"citations without a Sources entry: [2]"}');
    };

    const result = await exportMarkdownReport(request(), { run, scriptDir: "/skill" });

    expect(result).toEqual({
      path: null,
      error: "failed",
      detail: "citations without a Sources entry: [2]",
    });
  });

  test("refuses a report outside the workspace", async () => {
    await expect(
      exportMarkdownReport({ ...request(), path: "../elsewhere.md" }, { scriptDir: "/skill" }),
    ).rejects.toThrow();
  });
});
