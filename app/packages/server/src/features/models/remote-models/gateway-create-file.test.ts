import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertCreatableRemotePath,
  createRemoteGatewayFile,
  REMOTE_CREATE_FILE_TOOL,
  REMOTE_CREATE_FILE_TOOL_NAME,
} from "./gateway-create-file.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let root = "";

beforeEach(async () => {
  root = await createTempDir("amble-remote-create-", { cleanup: "manual" });
});

afterEach(async () => {
  await removeTempDir(root);
});

async function exists(relativePath: string): Promise<boolean> {
  try {
    await stat(join(root, relativePath));
    return true;
  } catch {
    return false;
  }
}

describe("remote gateway new-file creation", () => {
  it("uses the shared write-tool name so host mode and approval rules apply", () => {
    // `write_file` is already classified as a write by the managed provider, so
    // plan mode refuses it and build mode asks for approval. A new name would
    // have been offered read-only in plan mode and run without a prompt.
    expect(REMOTE_CREATE_FILE_TOOL_NAME).toBe("write_file");
    expect(REMOTE_CREATE_FILE_TOOL.parameters.required).toEqual(["path", "content"]);
  });

  it("creates a nested file and the parent directories it needs", async () => {
    const result = await createRemoteGatewayFile({
      root,
      relativePath: "src/agents/agent.ts",
      content: "export const agent = true;\n",
    });
    expect(result.detail).toEqual({
      type: "write",
      filePath: "src/agents/agent.ts",
      content: "export const agent = true;\n",
    });
    expect(await readFile(join(root, "src", "agents", "agent.ts"), "utf8")).toBe(
      "export const agent = true;\n",
    );
  });

  it("removes directories it created when the write is refused", async () => {
    await expect(
      createRemoteGatewayFile({
        root,
        relativePath: "generated/deep/denied.ts",
        content: "nope\n",
        authorizeWrite: async () => false,
      }),
    ).rejects.toThrow("FILE_WRITE_DENIED");
    expect(await exists("generated")).toBe(false);
    expect(await exists("generated/deep")).toBe(false);
    expect(await exists("generated/deep/denied.ts")).toBe(false);
  });

  it("keeps a pre-existing directory and a directory that is no longer empty", async () => {
    await mkdir(join(root, "keep"), { recursive: true });
    await expect(
      createRemoteGatewayFile({
        root,
        relativePath: "keep/denied.ts",
        content: "nope\n",
        authorizeWrite: async () => false,
      }),
    ).rejects.toThrow("FILE_WRITE_DENIED");
    expect(await exists("keep")).toBe(true);
  });

  it("refuses to overwrite an existing file and leaves its contents untouched", async () => {
    await writeFile(join(root, "keep.ts"), "original\n", "utf8");
    await expect(
      createRemoteGatewayFile({ root, relativePath: "keep.ts", content: "replaced\n" }),
    ).rejects.toThrow("FILE_EXISTS");
    expect(await readFile(join(root, "keep.ts"), "utf8")).toBe("original\n");
  });

  it("leaves no file behind when the write is not authorized", async () => {
    await expect(
      createRemoteGatewayFile({
        root,
        relativePath: "denied.ts",
        content: "nope\n",
        authorizeWrite: async () => false,
      }),
    ).rejects.toThrow("FILE_WRITE_DENIED");
    expect(await exists("denied.ts")).toBe(false);
  });

  it("denies paths the other remote gateway tools would refuse", async () => {
    for (const relativePath of [
      "../../escape.ts",
      "node_modules/pkg/index.ts",
      ".env",
      "config/credentials.json",
      "assets/logo.png",
      "",
    ]) {
      expect(() => assertCreatableRemotePath(relativePath)).toThrow("DEVELOPER_SOURCE_DENIED");
    }
    await expect(
      createRemoteGatewayFile({ root, relativePath: "secrets/token.json", content: "{}" }),
    ).rejects.toThrow("DEVELOPER_SOURCE_DENIED");
    expect(await exists("secrets/token.json")).toBe(false);
  });

  it("stops before any gateway call when the route is already gone", async () => {
    await expect(
      createRemoteGatewayFile({
        root,
        relativePath: "late.ts",
        content: "late\n",
        assertActive: () => {
          throw new Error("REMOTE_MODEL_OFFLINE");
        },
      }),
    ).rejects.toThrow("REMOTE_MODEL_OFFLINE");
    expect(await exists("late.ts")).toBe(false);
  });

  it("removes the created file when the route dies between the create and the write", async () => {
    let checks = 0;
    await expect(
      createRemoteGatewayFile({
        root,
        relativePath: "revoked.ts",
        content: "revoked\n",
        assertActive: () => {
          checks += 1;
          if (checks > 2) throw new Error("REMOTE_MODEL_DENIED");
        },
      }),
    ).rejects.toThrow("REMOTE_MODEL_DENIED");
    expect(await exists("revoked.ts")).toBe(false);
  });
});
