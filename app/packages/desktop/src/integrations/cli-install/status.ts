import { promises as fs } from "node:fs";
import path from "node:path";

export function windowsCliTrampoline(shimPath: string): string {
  return [
    "@echo off",
    `set "BUNDLED_CLI=${shimPath.replaceAll("%", "%%")}"`,
    `if not exist "%BUNDLED_CLI%" (`,
    `  echo Amble CLI not found at %BUNDLED_CLI% — is Amble installed? 1>&2`,
    `  exit /b 1`,
    `)`,
    // This is the final command: a direct .cmd chain preserves its exit code.
    // `call` would expand percents in the path a second time.
    `"%BUNDLED_CLI%" %*`,
  ].join("\r\n");
}

export function isRecognizedUnixCliSource(platform: NodeJS.Platform, sourcePath: string): boolean {
  const normalized = sourcePath.replaceAll("\\", "/");
  if (platform === "darwin") {
    return /\/(?:Amble[^/]*|Paseo[^/]*)\.app\/Contents\/Resources\/bin\/paseo$/.test(normalized);
  }
  if (platform === "linux") {
    return (
      normalized.endsWith("/resources/bin/paseo") ||
      /\/(?:Amble[^/]*|Paseo[^/]*)\.AppImage$/i.test(normalized)
    );
  }
  return false;
}

export async function isExecutableFile(sourcePath: string): Promise<boolean> {
  const file = await fs.stat(sourcePath);
  return file.isFile() && (file.mode & 0o111) !== 0;
}

export async function isCurrentCliInstall(input: {
  platform: NodeJS.Platform;
  targetPath: string;
  sourcePath: string;
}): Promise<boolean> {
  try {
    const target = await fs.lstat(input.targetPath);
    if (input.platform === "win32") {
      if (!target.isFile()) return false;
      const actual = await fs.readFile(input.targetPath, "utf-8");
      if (
        actual.replace(/\r\n/g, "\n") !==
        windowsCliTrampoline(input.sourcePath).replace(/\r\n/g, "\n")
      ) {
        return false;
      }
    } else {
      if (!target.isSymbolicLink()) return false;
      const link = await fs.readlink(input.targetPath);
      if (path.resolve(path.dirname(input.targetPath), link) !== path.resolve(input.sourcePath)) {
        return false;
      }
    }
    return input.platform === "win32"
      ? (await fs.stat(input.sourcePath)).isFile()
      : await isExecutableFile(input.sourcePath);
  } catch {
    return false;
  }
}

// An unpackaged app can coexist with an installed release using another shim.
export async function isWorkingCliInstall(input: {
  platform: NodeJS.Platform;
  targetPath: string;
}): Promise<boolean> {
  try {
    const target = await fs.lstat(input.targetPath);
    if (input.platform !== "win32") {
      if (!target.isSymbolicLink()) return false;
      const link = await fs.readlink(input.targetPath);
      const sourcePath = path.resolve(path.dirname(input.targetPath), link);
      return (
        isRecognizedUnixCliSource(input.platform, sourcePath) &&
        (await isExecutableFile(sourcePath))
      );
    }
    if (!target.isFile()) return false;
    const actual = await fs.readFile(input.targetPath, "utf-8");
    const escapedSourcePath = /^@echo off\r?\nset "BUNDLED_CLI=([^"\r\n]+)"/.exec(actual)?.[1];
    const sourcePath = escapedSourcePath?.replaceAll("%%", "%");
    return sourcePath ? isCurrentCliInstall({ ...input, sourcePath }) : false;
  } catch {
    return false;
  }
}

export async function installCliTarget(input: {
  platform: NodeJS.Platform;
  targetPath: string;
  sourcePath: string;
}): Promise<void> {
  // A dev launch may have no bundled shim. Check before removing an existing command.
  const validSource =
    input.platform === "win32"
      ? (await fs.stat(input.sourcePath)).isFile()
      : await isExecutableFile(input.sourcePath);
  if (!validSource) {
    throw new Error(`CLI source is not a file: ${input.sourcePath}`);
  }
  await fs.mkdir(path.dirname(input.targetPath), { recursive: true });
  try {
    await fs.lstat(input.targetPath);
    await fs.unlink(input.targetPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (input.platform === "win32") {
    await fs.writeFile(input.targetPath, windowsCliTrampoline(input.sourcePath), "utf-8");
  } else {
    await fs.symlink(input.sourcePath, input.targetPath);
  }
}
