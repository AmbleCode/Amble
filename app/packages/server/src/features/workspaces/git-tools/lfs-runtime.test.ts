import path from "node:path";
import { createHash } from "node:crypto";
import { realpath, writeFile, readFile, rm, mkdir } from "node:fs/promises";
import { afterEach, expect, test } from "vitest";
import { runGitCommandBytes } from "../../../utils/run-git-command.js";
import { LfsRuntime, type LfsContext, type LfsRuntimePorts } from "./lfs-runtime.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
const payload = Buffer.from("payload");
function pointer(bytes: Uint8Array) {
  return `version https://git-lfs.github.com/spec/v1\noid sha256:${createHash("sha256").update(bytes).digest("hex")}\nsize ${bytes.byteLength}\n`;
}
async function fixture(bytes = payload) {
  const root = await realpath(await createTempDir("amble-lfs-runtime-", { cleanup: "manual" }));
  roots.push(root);
  const env: Record<string, string | undefined> = Object.fromEntries(
    Object.keys(process.env)
      .filter((key) => /^GIT_/i.test(key))
      .map((key) => [key, undefined]),
  );
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: path.join(root, "unused-global"),
    GIT_ATTR_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_LITERAL_PATHSPECS: "1",
  });
  const git = async (args: string[], input?: string) =>
    runGitCommandBytes(["-c", `core.hooksPath=${path.join(root, "unused-hooks")}`, ...args], {
      cwd: root,
      envOverlay: env,
      input,
    });
  await git(["init", "-b", "main"]);
  await git(["config", "core.autocrlf", "false"]);
  await writeFile(path.join(root, ".gitattributes"), "safe.txt filter=lfs\n");
  await writeFile(path.join(root, "safe.txt"), pointer(bytes));
  await git(["add", "--", ".gitattributes", "safe.txt"]);
  await writeFile(path.join(root, "safe.txt"), bytes);
  const context: LfsContext = {
    workspaceId: "fixture",
    cwd: root,
    common: path.join(root, ".git"),
    gitDir: path.join(root, ".git"),
    head: null,
    sourceGeneration: "source",
  };
  let allowed = true,
    finalDenied = false,
    commands = 0;
  const admit = async () => {
    if (!allowed) throw new Error("GIT_TOOLS_DENIED");
  };
  const ports: LfsRuntimePorts = {
    signal: new AbortController().signal,
    authorize: admit,
    path: async (_context, relative) => {
      await admit();
      if (relative === ".env") throw new Error("GIT_TOOLS_PATH_DENIED");
    },
    attributes: async () => admit(),
    git: async (_context, args, maxOutputBytes) => {
      commands++;
      const result = await runGitCommandBytes(
        ["-c", `core.hooksPath=${path.join(root, "unused-hooks")}`, ...args],
        {
          cwd: root,
          envOverlay: env,
          maxOutputBytes,
        },
      );
      if (result.truncated) throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
      return result.stdout;
    },
    finalAuthority: async () => {
      if (finalDenied) allowed = false;
      await admit();
    },
  };
  const runtime = new LfsRuntime(ports);
  return {
    root,
    git,
    read: () => runtime.read(context, ["safe.txt"]),
    runtime,
    context,
    denyFinal: () => {
      finalDenied = true;
    },
    commands: () => commands,
  };
}

test("actual index and current attribute sources stay distinct without running configured filters", async () => {
  const f = await fixture();
  const sentinel = path.join(f.root, "filter-used");
  await f.git(["config", "filter.lfs.clean", `echo touched > "${sentinel}"`]);
  await f.git(["config", "filter.lfs.smudge", `echo touched > "${sentinel}"`]);
  await writeFile(path.join(f.root, ".gitattributes"), "safe.txt -filter\n");
  const result = (await f.read()).result;
  expect(result.rows[0]).toMatchObject({
    content: "hydrated",
    attributes: {
      working: { attribute: "other", reported: "unset" },
      index: { attribute: "lfs", reported: "lfs" },
    },
  });
  expect(result.rows[0]!.working).toMatchObject({
    completeSha256: createHash("sha256").update(payload).digest("hex"),
    byteLength: "7",
    hashStatus: "complete",
  });
  await expect(readFile(sentinel)).rejects.toMatchObject({ code: "ENOENT" });
});

test("actual private info attributes override both views while external configured attributes are excluded", async () => {
  const f = await fixture();
  const external = path.join(f.root, "external-attributes");
  await writeFile(external, "safe.txt -filter\n");
  await f.git(["config", "core.attributesFile", external]);
  expect((await f.read()).result.rows[0]!.attributes.working.attribute).toBe("lfs");
  await mkdir(path.join(f.root, ".git", "info"), { recursive: true });
  await writeFile(path.join(f.root, ".git", "info", "attributes"), "safe.txt -filter\n");
  expect((await f.read()).result.rows[0]).toMatchObject({
    content: "pointer-like",
    attributes: { working: { reported: "unset" }, index: { reported: "unset" } },
  });
});

test("ordinary zero-size index pointer hydrates only from actual empty working bytes", async () => {
  const f = await fixture(Buffer.alloc(0));
  const row = (await f.read()).result.rows[0]!;
  expect(row.content).toBe("hydrated");
  expect(row.index).toMatchObject({ kind: "blob", pointer: { kind: "pointer", size: "0" } });
  expect(row.working).toMatchObject({
    kind: "file",
    byteLength: "0",
    pointer: { kind: "empty" },
    completeSha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  });
});

test("actual missing and changed working bytes never become hydrated", async () => {
  const f = await fixture();
  await rm(path.join(f.root, "safe.txt"));
  expect((await f.read()).result.rows[0]).toMatchObject({
    content: "missing",
    working: { kind: "absent" },
  });
  await writeFile(path.join(f.root, "safe.txt"), "changed");
  expect((await f.read()).result.rows[0]!.content).toBe("modified");
});

test("retained delivery detects later attribute and working changes", async () => {
  const f = await fixture();
  const first = await f.read();
  await writeFile(path.join(f.root, ".gitattributes"), "safe.txt filter=lfs\n# changed\n");
  await expect(first.confirmDelivery()).rejects.toThrow("LFS_SOURCE_CHANGED");
  const second = await f.read();
  await writeFile(path.join(f.root, "safe.txt"), "changed");
  await expect(second.confirmDelivery()).rejects.toThrow("LFS_SOURCE_CHANGED");
});

test("initial path denial performs no Git observation and final authority refuses projection", async () => {
  const f = await fixture();
  await expect(f.runtime.read(f.context, [".env"])).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  expect(f.commands()).toBe(0);
  f.denyFinal();
  await expect(f.read()).rejects.toThrow("GIT_TOOLS_DENIED");
});
