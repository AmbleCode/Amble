import { afterEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import { chmod, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import os from "node:os";
import {
  installCliTarget,
  isCurrentCliInstall,
  isWorkingCliInstall,
  windowsCliTrampoline,
} from "./status.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function fixture(platform: NodeJS.Platform = "win32") {
  const dir = await mkdtemp(path.join(os.tmpdir(), "amble-cli-status-"));
  tempDirs.push(dir);
  const bin = path.join(dir, "bin");
  await mkdir(bin);
  const sourcePath = path.join(
    dir,
    "resources",
    "bin",
    platform === "win32" ? "paseo.cmd" : "paseo",
  );
  await mkdir(path.dirname(sourcePath), { recursive: true });
  await writeFile(sourcePath, platform === "win32" ? "@echo off\r\n" : "#!/bin/sh\nexit 0\n");
  return { dir, bin, sourcePath };
}

describe("CLI installation status", () => {
  it("returns false when Unix source inspection rejects asynchronously", async () => {
    const { bin, sourcePath } = await fixture("linux");
    const targetPath = path.join(bin, "amble-foundation");
    const lstat = vi.spyOn(fs, "lstat").mockResolvedValue({
      isSymbolicLink: () => true,
    } as Awaited<ReturnType<typeof fs.lstat>>);
    const readlink = vi.spyOn(fs, "readlink").mockResolvedValue(sourcePath);
    const stat = vi
      .spyOn(fs, "stat")
      .mockRejectedValue(Object.assign(new Error("fixture source removed"), { code: "ENOENT" }));
    try {
      await expect(
        isCurrentCliInstall({ platform: "linux", targetPath, sourcePath }),
      ).resolves.toBe(false);
      expect(stat).toHaveBeenCalledExactlyOnceWith(sourcePath);
    } finally {
      lstat.mockRestore();
      readlink.mockRestore();
      stat.mockRestore();
    }
  });

  it("rejects an existing Windows wrapper that points to an old build", async () => {
    const { bin, sourcePath } = await fixture();
    const targetPath = path.join(bin, "amble-foundation.cmd");
    const oldPath = path.join(bin, "old-paseo.cmd");
    await writeFile(targetPath, windowsCliTrampoline(oldPath));
    expect(await isCurrentCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(false);
  });

  it("accepts the current Windows wrapper only while its bundled shim exists", async () => {
    const { bin, sourcePath } = await fixture();
    const targetPath = path.join(bin, "amble-foundation.cmd");
    await writeFile(targetPath, windowsCliTrampoline(sourcePath));
    expect(await isCurrentCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(true);
    await rm(sourcePath);
    expect(await isCurrentCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(false);
  });

  it("rejects a damaged Windows wrapper", async () => {
    const { bin, sourcePath } = await fixture();
    const targetPath = path.join(bin, "amble-foundation.cmd");
    await writeFile(targetPath, windowsCliTrampoline(sourcePath));
    const content = await readFile(targetPath, "utf-8");
    await writeFile(targetPath, content.replace('"%BUNDLED_CLI%" %*', "echo skipped"));
    expect(await isCurrentCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(false);
  });

  it("recognizes a working installed-release wrapper from an unpackaged launch", async () => {
    const { bin, sourcePath } = await fixture();
    const targetPath = path.join(bin, "amble-foundation.cmd");
    await writeFile(targetPath, windowsCliTrampoline(sourcePath));
    const missingDevShim = path.join(bin, "dev", "resources", "bin", "paseo.cmd");
    expect(
      await isCurrentCliInstall({ platform: "win32", targetPath, sourcePath: missingDevShim }),
    ).toBe(false);
    expect(await isWorkingCliInstall({ platform: "win32", targetPath })).toBe(true);

    const original = await readFile(targetPath);
    await expect(
      installCliTarget({ platform: "win32", targetPath, sourcePath: missingDevShim }),
    ).rejects.toThrow();
    expect(await readFile(targetPath)).toEqual(original);
  });

  it("leaves a stale wrapper intact when the proposed replacement source is missing", async () => {
    const { bin } = await fixture();
    const targetPath = path.join(bin, "amble-foundation.cmd");
    await writeFile(targetPath, "old wrapper");
    await expect(
      installCliTarget({
        platform: "win32",
        targetPath,
        sourcePath: path.join(bin, "missing.cmd"),
      }),
    ).rejects.toThrow();
    expect(await readFile(targetPath, "utf-8")).toBe("old wrapper");
  });

  it.skipIf(process.platform !== "win32")(
    "runs a shim from a path with literal percent signs and spaces",
    async () => {
      const { dir, bin } = await fixture();
      const sourcePath = path.join(
        dir,
        "Amble %LITERAL% with spaces",
        "resources",
        "bin",
        "paseo.cmd",
      );
      await mkdir(path.dirname(sourcePath), { recursive: true });
      await writeFile(sourcePath, "@echo off\r\necho SHIM_OK %1\r\nexit /b 7\r\n");
      const targetPath = path.join(bin, "amble-foundation.cmd");
      await installCliTarget({ platform: "win32", targetPath, sourcePath });
      expect(await isCurrentCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(true);
      expect(await isWorkingCliInstall({ platform: "win32", targetPath })).toBe(true);
      const run = spawnSync("cmd.exe", ["/d", "/c", targetPath, "argument"], {
        encoding: "utf-8",
        env: { ...process.env, LITERAL: "WRONG" },
      });
      expect(run.status).toBe(7);
      expect(run.stdout).toContain("SHIM_OK argument");
    },
  );

  it.skipIf(process.platform === "win32")(
    "checks the Unix symlink destination and target",
    async () => {
      const { bin, sourcePath } = await fixture("linux");
      await chmod(sourcePath, 0o755);
      const targetPath = path.join(bin, "amble-foundation");
      await symlink(sourcePath, targetPath);
      expect(await isCurrentCliInstall({ platform: "linux", targetPath, sourcePath })).toBe(true);
      await rm(sourcePath);
      expect(await isCurrentCliInstall({ platform: "linux", targetPath, sourcePath })).toBe(false);
    },
  );

  it.skipIf(process.platform === "win32")(
    "rejects unrelated or non-executable symlinks in the unpackaged-app exception",
    async () => {
      const { dir, bin } = await fixture("linux");
      const targetPath = path.join(bin, "amble-foundation");
      const unrelated = path.join(dir, "notes.txt");
      await writeFile(unrelated, "not a CLI", { mode: 0o755 });
      await symlink(unrelated, targetPath);
      expect(await isWorkingCliInstall({ platform: "linux", targetPath })).toBe(false);

      await rm(targetPath);
      const sourcePath = path.join(dir, "resources", "bin", "paseo");
      await writeFile(sourcePath, "#!/bin/sh\nexit 0\n", { mode: 0o644 });
      await symlink(sourcePath, targetPath);
      expect(await isWorkingCliInstall({ platform: "linux", targetPath })).toBe(false);
      await chmod(sourcePath, 0o755);
      expect(await isWorkingCliInstall({ platform: "linux", targetPath })).toBe(true);
    },
  );
});
