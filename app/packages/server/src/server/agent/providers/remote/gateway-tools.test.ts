import { mkdir, writeFile, readFile, symlink } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { createRemoteGatewayWorkspace } from "./gateway-tools.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function workspace() {
  const root = await createTempDir("amble-remote-gateway-", { cleanup: "manual" });
  roots.push(root);
  await writeFile(join(root, "main.ts"), "const value = 1;\n", "utf8");
  await writeFile(join(root, "secret.txt"), "private", "utf8");
  return root;
}

describe("remote gateway workspace", () => {
  test("denies traversal and secret source paths", async () => {
    const root = await workspace();
    const gateway = createRemoteGatewayWorkspace({ root });
    await expect(
      gateway.executeTool(root, "read_file", { path: "../secret.txt" }),
    ).rejects.toThrow();
    await expect(gateway.executeTool(root, "read_file", { path: "secret.txt" })).rejects.toThrow();
  });

  test("searches permitted project source and hides denied names and symlink targets", async () => {
    const root = await workspace();
    const outside = await workspace();
    await mkdir(join(root, "src"));
    await mkdir(join(root, "node_modules"));
    await writeFile(join(root, "src", "nested.ts"), "export const answer = 'needle';\n");
    await writeFile(join(root, "credentials.json"), "needle-private\n");
    await writeFile(join(root, ".env.local"), "needle-env\n");
    await writeFile(join(root, "node_modules", "dependency.ts"), "needle-dependency\n");
    await writeFile(join(outside, "outside.ts"), "needle-outside\n");
    await symlink(outside, join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
    const gateway = createRemoteGatewayWorkspace({ root });
    const definitions = gateway.toolDefinitions();
    expect(definitions.map((tool) => tool.name)).toContain("grep");
    const search = await gateway.executeTool(root, "grep", { pattern: "NEEDLE" });
    expect(search.content).toContain("src/nested.ts:1:");
    expect(search.content).not.toMatch(/credentials|\.env|dependency|outside|linked|private/);
    const listing = await gateway.executeTool(root, "list_files", { path: "." });
    expect(listing.content).toContain("main.ts");
    expect(listing.content).toContain("src/");
    expect(listing.content).not.toMatch(/secret|credentials|\.env|node_modules|linked/);
  });

  test("search is literal, bounded and denied paths never appear in results", async () => {
    const root = await workspace();
    await writeFile(
      join(root, "many.ts"),
      `${"needle.* literal\n".repeat(120)}${"x".repeat(20000)}`,
    );
    const gateway = createRemoteGatewayWorkspace({ root });
    const literal = await gateway.executeTool(root, "grep", { pattern: "needle.*" });
    expect(literal.content).toContain("many.ts:1:");
    expect(literal.content.length).toBeLessThanOrEqual(16 * 1024);
    expect(literal.content).toContain("Results truncated; narrow the search.");
    expect(literal.detail).toMatchObject({ type: "search", numMatches: 80, truncated: true });
    await expect(
      gateway.executeTool(root, "grep", { pattern: "needle", path: "../" }),
    ).rejects.toThrow();
    await expect(
      gateway.executeTool(root, "grep", { pattern: "needle", path: "secret.txt" }),
    ).rejects.toThrow();
    await expect(gateway.executeTool(root, "grep", { pattern: "x".repeat(257) })).rejects.toThrow(
      "REMOTE_TOOL_INVALID_INPUT",
    );
  });

  test("depth-limited search reports incomplete results to the model", async () => {
    const root = await workspace();
    let directory = root;
    for (let depth = 0; depth < 9; depth++) {
      directory = join(directory, `level${depth}`);
      await mkdir(directory);
    }
    await writeFile(join(directory, "deep.ts"), "needle\n");
    const gateway = createRemoteGatewayWorkspace({ root });
    const search = await gateway.executeTool(root, "grep", { pattern: "needle" });
    expect(search.content).toContain("No matches.");
    expect(search.content).toContain("Results truncated; narrow the search.");
    expect(search.content).not.toContain("deep.ts");
  });

  test("search observes route cancellation while scanning", async () => {
    const root = await workspace();
    await writeFile(join(root, "other.ts"), "needle\n");
    const gateway = createRemoteGatewayWorkspace({ root });
    let checks = 0;
    await expect(
      gateway.executeTool(root, "grep", { pattern: "needle" }, () => {
        if (++checks > 5) throw new Error("REMOTE_MODEL_CANCELED");
      }),
    ).rejects.toThrow("REMOTE_MODEL_CANCELED");
  });

  test("runs an existing-file edit only with final authorization", async () => {
    const root = await workspace();
    let allowed = false;
    const gateway = createRemoteGatewayWorkspace({ root, authorizeWrite: async () => allowed });
    await expect(
      gateway.executeTool(root, "edit_file", { path: "main.ts", old_string: "1", new_string: "2" }),
    ).rejects.toThrow("FILE_WRITE_DENIED");
    allowed = true;
    await expect(
      gateway.executeTool(root, "edit_file", { path: "main.ts", old_string: "1", new_string: "2" }),
    ).resolves.toMatchObject({ content: expect.stringContaining("Updated") });
  });

  test("creates a new file through the gateway and refuses to overwrite one", async () => {
    const root = await workspace();
    const gateway = createRemoteGatewayWorkspace({ root });
    await expect(
      gateway.executeTool(root, "write_file", {
        path: "created.ts",
        content: "export const a = 1;\n",
      }),
    ).resolves.toMatchObject({ content: expect.stringContaining("Created created.ts") });
    expect(await readFile(join(root, "created.ts"), "utf8")).toBe("export const a = 1;\n");
    await expect(
      gateway.executeTool(root, "write_file", { path: "main.ts", content: "replaced\n" }),
    ).rejects.toThrow("FILE_EXISTS");
    expect(await readFile(join(root, "main.ts"), "utf8")).toBe("const value = 1;\n");
  });

  test("fails closed for a new file the write gateway will not authorize", async () => {
    const root = await workspace();
    const gateway = createRemoteGatewayWorkspace({ root, authorizeWrite: async () => false });
    await expect(
      gateway.executeTool(root, "write_file", { path: "denied/denied.ts", content: "x" }),
    ).rejects.toThrow("FILE_WRITE_DENIED");
    await expect(readFile(join(root, "denied", "denied.ts"), "utf8")).rejects.toThrow();
  });

  test("refuses an unsupported tool name", async () => {
    const root = await workspace();
    const gateway = createRemoteGatewayWorkspace({ root });
    await expect(gateway.executeTool(root, "run_command", { path: "main.ts" })).rejects.toThrow(
      "REMOTE_TOOL_UNSUPPORTED",
    );
  });

  test("denies a symlinked escape from the approved workspace", async () => {
    const root = await workspace();
    const outside = await workspace();
    await symlink(outside, join(root, "escape"), process.platform === "win32" ? "junction" : "dir");
    const gateway = createRemoteGatewayWorkspace({ root });
    await expect(
      gateway.executeTool(root, "read_file", { path: "escape/main.ts" }),
    ).rejects.toThrow();
  });

  test("cancellation during the final authorization prevents the rename", async () => {
    const root = await workspace();
    let active = true;
    let checks = 0;
    const gateway = createRemoteGatewayWorkspace({
      root,
      authorizeWrite: async () => {
        if (++checks === 2) active = false;
        return true;
      },
    });
    await expect(
      gateway.executeTool(
        root,
        "edit_file",
        { path: "main.ts", old_string: "1", new_string: "2" },
        () => {
          if (!active) throw new Error("REMOTE_MODEL_CANCELED");
        },
      ),
    ).rejects.toThrow("REMOTE_MODEL_CANCELED");
    expect(await readFile(join(root, "main.ts"), "utf8")).toBe("const value = 1;\n");
  });
});
