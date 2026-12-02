import { afterEach, describe, expect, it } from "vitest";
import {
  chmod,
  mkdtemp,
  mkdir,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { windowsCliTrampoline } from "../../../integrations/cli-install/status.js";
import { repairStaleCliInstall } from "./repair.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function fixture() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "amble-cli-repair-"));
  tempDirs.push(dir);
  const bin = path.join(dir, "bin");
  await mkdir(bin);
  const shim = async (name: string) => {
    const file = path.join(dir, name, "resources", "bin", "paseo.cmd");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "@echo off\r\n");
    return file;
  };
  return { dir, bin, shim, targetPath: path.join(bin, "amble.cmd") };
}

describe("repairStaleCliInstall (Windows wrapper)", () => {
  it("rewrites a wrapper whose build no longer exists for the running app", async () => {
    const { targetPath, shim, dir } = await fixture();
    const gone = path.join(dir, "deleted-build", "resources", "bin", "paseo.cmd");
    await writeFile(targetPath, windowsCliTrampoline(gone));
    const sourcePath = await shim("running");

    expect(await repairStaleCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(
      "repaired",
    );
    expect(await readFile(targetPath, "utf-8")).toBe(windowsCliTrampoline(sourcePath));
  });

  it("leaves a wrapper alone while its own build still works", async () => {
    const { targetPath, shim } = await fixture();
    const other = await shim("installed-release");
    await writeFile(targetPath, windowsCliTrampoline(other));
    const before = await readFile(targetPath);

    expect(
      await repairStaleCliInstall({
        platform: "win32",
        targetPath,
        sourcePath: await shim("running"),
      }),
    ).toBe("other-build-working");
    expect(await readFile(targetPath)).toEqual(before);
  });

  it("reports current and does not rewrite an up-to-date wrapper", async () => {
    const { targetPath, shim } = await fixture();
    const sourcePath = await shim("running");
    await writeFile(targetPath, windowsCliTrampoline(sourcePath));
    expect(await repairStaleCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(
      "current",
    );
  });

  it("never creates a missing command", async () => {
    const { targetPath, shim } = await fixture();
    expect(
      await repairStaleCliInstall({
        platform: "win32",
        targetPath,
        sourcePath: await shim("running"),
      }),
    ).toBe("absent");
    await expect(readFile(targetPath)).rejects.toThrow();
  });

  it("never overwrites a file this app did not write", async () => {
    const { targetPath, shim } = await fixture();
    await writeFile(targetPath, "@echo off\r\necho my own amble wrapper\r\n");
    expect(
      await repairStaleCliInstall({
        platform: "win32",
        targetPath,
        sourcePath: await shim("running"),
      }),
    ).toBe("foreign");
    expect(await readFile(targetPath, "utf-8")).toContain("my own amble wrapper");
  });

  it("keeps a stale wrapper when the running app has no bundled shim", async () => {
    const { targetPath, dir } = await fixture();
    const gone = path.join(dir, "deleted-build", "resources", "bin", "paseo.cmd");
    await writeFile(targetPath, windowsCliTrampoline(gone));
    const before = await readFile(targetPath);

    expect(
      await repairStaleCliInstall({
        platform: "win32",
        targetPath,
        sourcePath: path.join(dir, "dev", "resources", "bin", "paseo.cmd"),
      }),
    ).toBe("source-unavailable");
    expect(await readFile(targetPath)).toEqual(before);
  });

  it("round-trips a shim path containing percent signs", async () => {
    const { targetPath, shim, dir } = await fixture();
    const gone = path.join(dir, "50%off", "resources", "bin", "paseo.cmd");
    await writeFile(targetPath, windowsCliTrampoline(gone));
    const sourcePath = await shim("running");
    expect(await repairStaleCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(
      "repaired",
    );
  });
});

// Exact output of the pre-fix installer (`buildCmdTrampoline` in install.ts, joined with CRLF).
function legacyTrampoline(shimPath: string): string {
  return [
    "@echo off",
    `set "BUNDLED_CLI=${shimPath}"`,
    `if not exist "%BUNDLED_CLI%" (`,
    `  echo Amble CLI not found at %BUNDLED_CLI% — is Amble installed? 1>&2`,
    `  exit /b 1`,
    `)`,
    `call "%BUNDLED_CLI%" %*`,
    `exit /b %errorlevel%`,
  ].join("\r\n");
}

describe("repairStaleCliInstall (legacy installer wrapper)", () => {
  it.each([
    ["CRLF", (text: string) => text],
    ["LF", (text: string) => text.replaceAll("\r\n", "\n")],
    ["CRLF with trailing newline", (text: string) => `${text}\r\n`],
  ])("repairs a legacy %s wrapper that names a deleted build", async (_name, format) => {
    const { targetPath, shim, dir } = await fixture();
    const gone = path.join(dir, "amble-on-paseo-old", "resources", "bin", "paseo.cmd");
    await writeFile(targetPath, format(legacyTrampoline(gone)));
    const sourcePath = await shim("running");

    expect(await repairStaleCliInstall({ platform: "win32", targetPath, sourcePath })).toBe(
      "repaired",
    );
    expect(await readFile(targetPath, "utf-8")).toBe(windowsCliTrampoline(sourcePath));
  });

  it("leaves a legacy wrapper alone while its build still works", async () => {
    const { targetPath, shim } = await fixture();
    await writeFile(targetPath, legacyTrampoline(await shim("installed-release")));
    const before = await readFile(targetPath);
    expect(
      await repairStaleCliInstall({
        platform: "win32",
        targetPath,
        sourcePath: await shim("running"),
      }),
    ).toBe("other-build-working");
    expect(await readFile(targetPath)).toEqual(before);
  });
});

describe.skipIf(process.platform === "win32")("repairStaleCliInstall (symlink)", () => {
  it("relinks a dangling Amble symlink and leaves a foreign one", async () => {
    const { bin, dir } = await fixture();
    const linuxSource = path.join(dir, "running", "resources", "bin", "paseo");
    await mkdir(path.dirname(linuxSource), { recursive: true });
    await writeFile(linuxSource, "#!/bin/sh\nexit 0\n");
    await chmod(linuxSource, 0o755);
    const targetPath = path.join(bin, "amble");
    await symlink(path.join(dir, "gone", "resources", "bin", "paseo"), targetPath);
    expect(
      await repairStaleCliInstall({ platform: "linux", targetPath, sourcePath: linuxSource }),
    ).toBe("repaired");
    expect(path.resolve(path.dirname(targetPath), await readlink(targetPath))).toBe(linuxSource);

    const foreign = path.join(bin, "foreign");
    await symlink(path.join(dir, "elsewhere", "tool"), foreign);
    expect(
      await repairStaleCliInstall({
        platform: "linux",
        targetPath: foreign,
        sourcePath: linuxSource,
      }),
    ).toBe("foreign");
  });
});
