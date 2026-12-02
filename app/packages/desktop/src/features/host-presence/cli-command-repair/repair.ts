import { promises as fs } from "node:fs";
import path from "node:path";
import {
  installCliTarget,
  isCurrentCliInstall,
  isExecutableFile,
  isRecognizedUnixCliSource,
} from "../../../integrations/cli-install/status.js";

export type CliRepairOutcome =
  | "absent"
  | "current"
  | "foreign"
  | "other-build-working"
  | "source-unavailable"
  | "repaired";

/** The shim a wrapper installed by this app points at, or null when the file is not ours. */
async function recordedWrapperSource(
  platform: NodeJS.Platform,
  targetPath: string,
): Promise<string | null> {
  const target = await fs.lstat(targetPath);
  if (platform !== "win32") {
    if (!target.isSymbolicLink()) return null;
    const source = path.resolve(path.dirname(targetPath), await fs.readlink(targetPath));
    return isRecognizedUnixCliSource(platform, source) ? source : null;
  }
  if (!target.isFile()) return null;
  const actual = await fs.readFile(targetPath, "utf-8");
  const escaped =
    /^@echo off\r?\nset "BUNDLED_CLI=([^"\r\n]+)"\r?\nif not exist "%BUNDLED_CLI%" \(\r?\n {2}echo \S+ CLI not found at %BUNDLED_CLI%/.exec(
      actual,
    )?.[1];
  const source = escaped?.replaceAll("%%", "%");
  return source && /[\\/]paseo\.cmd$/i.test(source) ? source : null;
}

/**
 * Rewrites an Amble-installed command whose baked-in shim no longer exists (the build it
 * named was moved or deleted) so it points at the running app. It never creates the command
 * (the person chose whether to install it), never touches a file this app did not write, and
 * leaves a wrapper alone while its own shim still works, so a second install can coexist.
 */
export async function repairStaleCliInstall(input: {
  platform: NodeJS.Platform;
  targetPath: string;
  sourcePath: string;
}): Promise<CliRepairOutcome> {
  let recorded: string | null;
  try {
    recorded = await recordedWrapperSource(input.platform, input.targetPath);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "absent" : "foreign";
  }
  if (!recorded) return "foreign";
  if (await isCurrentCliInstall(input)) return "current";
  const recordedWorks =
    input.platform === "win32"
      ? await fs.stat(recorded).then(
          (file) => file.isFile(),
          () => false,
        )
      : await isExecutableFile(recorded).then(
          (ok) => ok,
          () => false,
        );
  if (recordedWorks) return "other-build-working";
  try {
    await installCliTarget(input);
    return "repaired";
  } catch {
    return "source-unavailable";
  }
}
