import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { searchWorkspaceFiles, type SourceReadPolicy } from "./workspace-search.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

// A stand-in for any narrower caller. The walker stays caller-neutral: it takes the
// bound and the decisions from the caller and imports no role's rules.
const policyFor = (denied: RegExp, maxBytes = 1024): SourceReadPolicy => ({
  maxBytes,
  authorizeEntry: async ({ relativePath }) => !denied.test(relativePath),
  authorizeRead: async ({ relativePath }) => !denied.test(relativePath),
  authorizeListing: async ({ relativePath }) => !denied.test(relativePath),
});

const createdRoots: string[] = [];

async function createWorkspace(files: Record<string, string | Buffer>): Promise<string> {
  const root = await createTempDir("paseo-search-", { cleanup: "manual" });
  createdRoots.push(root);
  for (const [relativePath, contents] of Object.entries(files)) {
    const absolutePath = path.join(root, relativePath);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, contents);
  }
  return root;
}

afterEach(async () => {
  await Promise.all(createdRoots.splice(0).map((root) => removeTempDir(root)));
});

describe("searchWorkspaceFiles", () => {
  it("matches filenames in files mode", async () => {
    const root = await createWorkspace({
      "src/app.ts": "const value = 1;\n",
      "src/other.md": "nothing\n",
    });

    const result = await searchWorkspaceFiles({ cwd: root, query: "APP", mode: "files" });

    expect(result).toEqual({
      results: [{ path: "src/app.ts" }],
      scanned: 2,
      skipped: 0,
      truncated: false,
    });
  });

  it("returns text matches with line, column and preview", async () => {
    const root = await createWorkspace({
      "src/app.ts": "const needle = 1;\nconst other = 2;\n",
    });

    const result = await searchWorkspaceFiles({ cwd: root, query: "needle", mode: "text" });

    expect(result.results).toEqual([
      {
        path: "src/app.ts",
        line: 1,
        column: 7,
        length: 6,
        preview: "const needle = 1;",
      },
    ]);
    expect(result.skipped).toBe(0);
    expect(result.truncated).toBe(false);
  });

  it("honours case-sensitive matching", async () => {
    const root = await createWorkspace({ "src/app.ts": "needle\nNEEDLE\n" });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "NEEDLE",
      mode: "text",
      matchCase: true,
    });

    expect(result.results.map((match) => match.line)).toEqual([2]);
  });

  it("honours whole-word matching", async () => {
    const root = await createWorkspace({ "src/app.ts": "needle\nneedles\n" });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "needle",
      mode: "text",
      wholeWord: true,
    });

    expect(result.results.map((match) => match.line)).toEqual([1]);
  });

  it("honours regular-expression matching", async () => {
    const root = await createWorkspace({ "src/app.ts": "const needle = 42;\n" });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "\\d+",
      mode: "text",
      regex: true,
    });

    expect(result.results).toEqual([
      {
        path: "src/app.ts",
        line: 1,
        column: 16,
        length: 2,
        preview: "const needle = 42;",
      },
    ]);
  });

  it("returns no results for an invalid regular expression", async () => {
    const root = await createWorkspace({ "src/app.ts": "needle\n" });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "(",
      mode: "text",
      regex: true,
    });

    expect(result).toEqual({ results: [], scanned: 0, skipped: 0, truncated: false });
  });

  it("honours a folder scope", async () => {
    const root = await createWorkspace({
      "src/app.ts": "needle\n",
      "docs/guide.md": "needle\n",
    });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "needle",
      mode: "text",
      scope: "src",
    });

    expect(result.results.map((match) => match.path)).toEqual(["src/app.ts"]);
  });

  it("honours a single-file scope", async () => {
    const root = await createWorkspace({
      "src/app.ts": "needle\n",
      "src/other.ts": "needle\n",
    });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "needle",
      mode: "text",
      scope: "src/other.ts",
    });

    expect(result.results.map((match) => match.path)).toEqual(["src/other.ts"]);
  });

  it("skips dependency, hidden and binary files", async () => {
    const root = await createWorkspace({
      "src/app.ts": "needle\n",
      "node_modules/dep.ts": "needle\n",
      ".hidden/secret.ts": "needle\n",
      "assets/logo.bin": Buffer.from("needle\0binary"),
    });

    const result = await searchWorkspaceFiles({ cwd: root, query: "needle", mode: "text" });

    expect(result.results.map((match) => match.path)).toEqual(["src/app.ts"]);
    expect(result.skipped).toBeGreaterThanOrEqual(1);
  });

  it("rejects an empty query", async () => {
    const root = await createWorkspace({ "src/app.ts": "needle\n" });

    await expect(searchWorkspaceFiles({ cwd: root, query: "   ", mode: "text" })).rejects.toThrow(
      "Enter a filename or text query of 1 to 200 characters.",
    );
  });

  it("rejects a traversal scope", async () => {
    const root = await createWorkspace({ "src/app.ts": "needle\n" });

    await expect(
      searchWorkspaceFiles({ cwd: root, query: "needle", mode: "text", scope: "../outside" }),
    ).rejects.toThrow("Invalid search scope");
  });
});

describe("caller-scoped read policy", () => {
  it("skips content that grows beyond the caller bound after authorization", async () => {
    const root = await createWorkspace({ "app.ts": "needle" });
    const policy = policyFor(/never/, 6);
    policy.authorizeRead = async () => {
      await fs.appendFile(path.join(root, "app.ts"), "x".repeat(128));
      return true;
    };
    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "needle",
      mode: "text",
      readPolicy: policy,
    });
    expect(result.results).toEqual([]);
    expect(result.skipped).toBe(1);
  });

  it("drops denied files before reading them", async () => {
    const root = await createWorkspace({
      "src/app.ts": "needle\n",
      "secrets.yaml": "needle\n",
    });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "needle",
      mode: "text",
      readPolicy: policyFor(/^secrets\./),
    });

    expect(result.results.map((match) => match.path)).toEqual(["src/app.ts"]);
    expect(result.scanned).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it("drops denied nested directories and denied names in name-only mode", async () => {
    const root = await createWorkspace({
      "src/app.ts": "needle\n",
      "credentials/token.ts": "needle\n",
      "secrets.yaml": "needle\n",
    });

    // Name-only mode matches the path, and a denied path is never even matched.
    const result = await searchWorkspaceFiles({
      cwd: root,
      query: ".",
      mode: "files",
      readPolicy: policyFor(/^secrets\.|^credentials\//),
    });

    expect(result.results.map((match) => match.path)).toEqual(["src/app.ts"]);
    expect(result.skipped).toBe(2);
  });

  it("applies the caller's byte bound instead of the walker's own", async () => {
    const root = await createWorkspace({
      "src/small.ts": "needle\n",
      "src/large.ts": `${"x".repeat(4096)}needle\n`,
    });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "needle",
      mode: "text",
      // Well under the walker's own 1 MiB file bound, so only the caller's bound
      // can produce this denial.
      readPolicy: policyFor(/^never$/, 64),
    });

    expect(result.results.map((match) => match.path)).toEqual(["src/small.ts"]);
    expect(result.skipped).toBe(1);
  });

  it("tells the policy whether a scope is a directory", async () => {
    const root = await createWorkspace({
      "src/app.ts": "needle\n",
      "secrets.yaml": "needle\n",
    });
    const seen: Array<{ relativePath: string; directory?: boolean }> = [];
    const record = (input: { relativePath: string; directory?: boolean }) => {
      seen.push(input);
      return true;
    };
    const readPolicy: SourceReadPolicy = {
      maxBytes: 1024,
      authorizeEntry: async (input) => record(input),
      authorizeRead: async () => true,
      authorizeListing: async () => true,
    };

    // A scoped directory is announced as one; the entries the walker then visits
    // inside it are ordinary files.
    await searchWorkspaceFiles({
      cwd: root,
      query: "app",
      mode: "files",
      scope: "src",
      readPolicy,
    });
    expect(seen[0]).toEqual({
      root: expect.any(String),
      relativePath: "src",
      directory: true,
    });
    expect(seen.slice(1).every((entry) => entry.directory === undefined)).toBe(true);
    seen.length = 0;

    await searchWorkspaceFiles({
      cwd: root,
      query: "needle",
      mode: "text",
      scope: "secrets.yaml",
      readPolicy,
    });
    expect(seen.some((entry) => entry.directory === true)).toBe(false);

    // Per-file entries from the walker never claim to be a directory.
    seen.length = 0;
    await searchWorkspaceFiles({ cwd: root, query: "needle", mode: "files", readPolicy });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((entry) => entry.directory === undefined)).toBe(true);
  });

  it("keeps a large allowed file listable in name-only mode", async () => {
    // Name-only search never reads the file, so the caller's read bound must not
    // drop it. Denying on size here would remove a result the pre-read admission
    // already permitted.
    const root = await createWorkspace({ "src/large.ts": `${"x".repeat(4096)}\n` });

    const denied = await searchWorkspaceFiles({
      cwd: root,
      query: "large",
      mode: "files",
      readPolicy: policyFor(/^never$/, 64),
    });
    expect(denied.results.map((match) => match.path)).toEqual(["src/large.ts"]);

    // A content search of the same file still applies the read bound.
    const read = await searchWorkspaceFiles({
      cwd: root,
      query: "x",
      mode: "text",
      readPolicy: policyFor(/^never$/, 64),
    });
    expect(read.results).toEqual([]);
  });

  it("denies a scoped single file through the policy", async () => {
    const root = await createWorkspace({
      "src/app.ts": "needle\n",
      "secrets.yaml": "needle\n",
    });

    const result = await searchWorkspaceFiles({
      cwd: root,
      query: "needle",
      mode: "text",
      scope: "secrets.yaml",
      readPolicy: policyFor(/^secrets\./),
    });

    expect(result).toEqual({ results: [], scanned: 0, skipped: 0, truncated: false });
  });

  it("re-authorizes per entry so a revoked caller cannot finish a walk", async () => {
    const root = await createWorkspace({
      "src/a.ts": "needle\n",
      "src/b.ts": "needle\n",
      "src/c.ts": "needle\n",
    });
    let allowed = true;
    const readPolicy: SourceReadPolicy = {
      maxBytes: 1024,
      authorizeEntry: async () => allowed,
      authorizeRead: async () => allowed,
      authorizeListing: async () => allowed,
    };
    const result = await searchWorkspaceFiles({
      cwd: root,
      query: ".",
      mode: "files",
      readPolicy,
    });
    expect(result.results).toHaveLength(3);

    allowed = false;
    const revoked = await searchWorkspaceFiles({
      cwd: root,
      query: ".",
      mode: "files",
      readPolicy,
    });
    expect(revoked.results).toEqual([]);
    expect(revoked.skipped).toBe(3);
  });

  it("leaves an unrestricted search unchanged", async () => {
    const root = await createWorkspace({
      "src/app.ts": "needle\n",
      "secrets.yaml": "needle\n",
      "big.ts": `${"x".repeat(4096)}needle\n`,
    });

    const result = await searchWorkspaceFiles({ cwd: root, query: "needle", mode: "text" });

    // The full-Owner path still reads every name, including the ones a narrower
    // caller is denied, and still uses the walker's own file bound.
    expect(result.results.map((match) => match.path).sort()).toEqual([
      "big.ts",
      "secrets.yaml",
      "src/app.ts",
    ]);
  });
});
