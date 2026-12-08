import { execFileSync } from "node:child_process";
import { link, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  HOST_METADATA_WRITE_DENIED,
  HostMetadataWriteDeniedError,
  assertNotHostMetadataPath,
  createHostMetadataWriteGuard,
} from "./host-metadata-policy.js";
import { importExplorerFile } from "./service.js";

const windows = process.platform === "win32";
let base: string;
let root: string;

beforeEach(async () => {
  base = await mkdtemp(path.join(tmpdir(), "amble-metadata-guard-"));
  root = path.join(base, "workspace");
  await mkdir(path.join(root, ".lyre"), { recursive: true });
  await mkdir(path.join(root, "notes"), { recursive: true });
  await writeFile(path.join(root, ".lyre", "project-brief.json"), "{}\n");
  await writeFile(path.join(root, "notes", "a.md"), "hello\n");
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

async function denied(targetPath: string) {
  const attempt = assertNotHostMetadataPath({ root, targetPath });
  await expect(attempt).rejects.toBeInstanceOf(HostMetadataWriteDeniedError);
  await expect(attempt).rejects.toMatchObject({ code: HOST_METADATA_WRITE_DENIED });
}

describe("bot write guard for <workspace>/.lyre", () => {
  test("denies the Memory file, the proposal queue and any new file under .lyre", async () => {
    await denied(".lyre/project-brief.json");
    await denied(".lyre/project-lessons.json"); // does not exist yet: a forged proposal queue
    await denied(".lyre/anything-new.json");
    await denied(".lyre/deep/er/new.json");
    await denied(".lyre");
    await denied("./.lyre/project-brief.json");
    await denied(path.join(root, ".lyre", "project-brief.json"));
  });

  test("denies the .amble folder that holds credentials and its padded variants", async () => {
    await denied(".amble/store/asc-api-key.json");
    await denied(".amble/anything-new.json");
    await denied(".amble");
    await denied("notes/../.amble/store/x");
    await denied("  .amble/store/x");
    await denied(".AMBLE/store/x");
    // NTFS drops the trailing dot; POSIX treats `.amble.` as a different directory.
    if (windows) await denied(".amble./store/x");
  });

  test("denies case variants of .lyre", async () => {
    await denied(".LYRE/project-brief.json");
    await denied(".Amble/project-lessons.json");
    await denied(".LYRE");
  });

  test("denies dot-dot traversal that lands in .lyre", async () => {
    await denied("notes/../.lyre/project-brief.json");
    await denied("notes/../../workspace/.lyre/project-lessons.json");
    await denied(`${root}/notes/../.lyre/x.json`);
  });

  test("denies alternate separators, padding and the leading-space reading", async () => {
    await denied(".lyre\\project-brief.json");
    await denied("  .lyre/project-brief.json");
    await denied("notes\\..\\.lyre\\x.json");
  });

  test("denies a symlink or junction that points into .lyre, existing or new target", async () => {
    // A junction needs no privilege on Windows; a plain directory symlink does not on POSIX.
    await symlink(path.join(root, ".lyre"), path.join(root, "notes", "alias"), "junction");
    await denied("notes/alias/project-brief.json");
    await denied("notes/alias/project-lessons.json");
    await denied("notes/alias/new/file.json");
    await denied("notes/alias");
  });

  test("denies writes when .lyre is itself a link to another directory", async () => {
    const elsewhere = path.join(base, "elsewhere");
    await mkdir(elsewhere);
    await rm(path.join(root, ".lyre"), { recursive: true, force: true });
    await symlink(elsewhere, path.join(root, ".lyre"), "junction");
    await denied(".lyre/project-brief.json");
    // The daemon's real files live at the link target.
    await denied(path.join(elsewhere, "project-brief.json"));
    await denied(path.join(elsewhere, "new.json"));
  });

  test("denies a second name (hard link) for a file that may alias Memory", async () => {
    await link(
      path.join(root, ".lyre", "project-brief.json"),
      path.join(root, "notes", "alias.json"),
    );
    await denied("notes/alias.json");
  });

  test.runIf(windows)("denies Windows aliases: trailing dots, streams and 8.3 names", async () => {
    await denied(".lyre./project-lessons.json");
    await denied(".lyre /project-lessons.json");
    await denied(".lyre::$INDEX_ALLOCATION/project-lessons.json");
    await denied(".lyre/project-brief.json::$DATA");
    let short = "";
    try {
      // `cmd` expands the 8.3 name of the existing Memory file; unquoted, so skip paths with spaces.
      const existing = path.join(root, ".lyre", "project-brief.json");
      if (!/\s/.test(existing))
        short = path.dirname(
          execFileSync("cmd", ["/d", "/c", `for %I in (${existing}) do @echo %~sI`], {
            encoding: "utf8",
          }).trim(),
        );
    } catch {
      short = "";
    }
    // 8.3 generation is a volume setting; assert the alias only when the volume made one.
    if (short && short.toLowerCase() !== path.join(root, ".lyre").toLowerCase()) {
      await denied(path.join(short, "project-brief.json"));
      await denied(path.join(short, "project-lessons.json"));
    }
  });

  test("does not affect ordinary paths, look-alike names or paths outside the workspace", async () => {
    for (const ok of [
      "notes/a.md",
      "notes/new.md",
      "new-dir/file.txt",
      ".amble-backup/x.json",
      ".lyrex/x.json",
      "lyre/x.json",
      "notes/.amble-notes.md",
      path.join(base, "elsewhere", "x.json"),
    ])
      await expect(assertNotHostMetadataPath({ root, targetPath: ok })).resolves.toBeUndefined();
  });

  test("does not touch a different workspace's .lyre", async () => {
    const other = path.join(base, "other");
    await mkdir(path.join(other, ".lyre"), { recursive: true });
    await expect(
      assertNotHostMetadataPath({ root, targetPath: path.join(other, ".lyre", "x.json") }),
    ).resolves.toBeUndefined();
  });

  test("fails closed when the workspace root cannot be resolved", async () => {
    await expect(
      assertNotHostMetadataPath({ root: path.join(base, "missing"), targetPath: "a.md" }),
    ).rejects.toBeInstanceOf(HostMetadataWriteDeniedError);
  });

  test("the guard is path-only: the host's own gateway write to Memory still works", async () => {
    const guard = createHostMetadataWriteGuard(root);
    await expect(guard(".lyre/project-brief.json")).rejects.toBeInstanceOf(
      HostMetadataWriteDeniedError,
    );
    // The daemon's memory code calls the project filesystem gateway directly, with no bot guard.
    const result = await importExplorerFile({
      root,
      relativePath: ".lyre/project-lessons.json",
      contentBase64: Buffer.from('{"version":1}\n').toString("base64"),
      expectedRevision: null,
      authorizeWrite: Object.assign(async () => true, { current: () => true }),
    });
    expect(result.status).toBe("imported");
    expect(await readFile(path.join(root, ".lyre", "project-lessons.json"), "utf8")).toBe(
      '{"version":1}\n',
    );
  });
});
