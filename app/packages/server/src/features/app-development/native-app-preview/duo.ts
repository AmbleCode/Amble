/**
 * iPhone Duo, the folding Simulator: which of its two screens a frame belongs to, and the guest
 * helper that folds it. Screen sizes are from serve-sim's `device-pose.ts`, and the launchable
 * copy of the helper is adapted from its `launchable-helper.ts`
 * (https://github.com/EvanBacon/serve-sim, Apache-2.0).
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import type { Stats } from "node:fs";
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export const DUO_HELPER_NAME = "serve-sim-duo-hid";
const SERVE_SIM_DIR_ENV = "LYRE_SERVE_SIM_DIR";

/** Native pixels of the two panels; serve-sim picks the touch screen by these exact sizes. */
export const DUO_PANELS = {
  folded: { width: 1398, height: 2034 },
  open: { width: 2007, height: 2853 },
} as const;
export type DuoPose = keyof typeof DUO_PANELS;

export function isDuo(deviceType: string): boolean {
  return deviceType.endsWith(".iPhone-Duo");
}

/** The screen a frame shows, however it is turned or scaled: the inner one is far longer. */
export function duoPoseOf(frame: { width: number; height: number }): DuoPose {
  const between = (DUO_PANELS.folded.height + DUO_PANELS.open.height) / 2;
  return Math.max(frame.width, frame.height) > between ? "open" : "folded";
}

/** The bundled helper's path, or undefined where this host cannot fold a Simulator. */
export function resolveDuoHelper(
  environment: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
  architecture: string = process.arch,
): string | undefined {
  const directory = environment[SERVE_SIM_DIR_ENV];
  if (platform !== "darwin" || architecture !== "arm64" || !directory) return undefined;
  return path.posix.isAbsolute(directory) ? path.posix.join(directory, DUO_HELPER_NAME) : undefined;
}

const DYLD_ENV_ENTITLEMENT = "com.apple.security.cs.allow-dyld-environment-variables";

export interface LaunchableHelperDeps {
  /** Runs `codesign` with `args`; `output` is stdout and stderr combined. */
  codesign?: (args: string[]) => Promise<{ status: number | null; output: string }>;
  /** Where re-signed copies live. */
  cacheDir?: string;
}

function runCodesign(args: string[]) {
  return new Promise<{ status: number | null; output: string }>((resolve) => {
    execFile("/usr/bin/codesign", args, { timeout: 10_000 }, (error, stdout, stderr) => {
      resolve({ status: error ? 1 : 0, output: `${stdout}${stderr}` });
    });
  });
}

/** True when dyld would strip the DYLD_* variables `simctl spawn` supplies. */
function dropsDyldEnvironment(output: string): boolean {
  const flags = /flags=0x[0-9a-f]+\(([^)]*)\)/iu.exec(output)?.[1]?.split(",") ?? [];
  if (!flags.includes("runtime")) return false;
  const at = output.indexOf(DYLD_ENV_ENTITLEMENT);
  if (at < 0) return true;
  // Only the value directly after the key counts, never a later key's.
  const value = /^\s*(?:\[Value\]\s*\[Bool\]\s*(\w+)|<\/key>\s*<(\w+)\s*\/>)/u.exec(
    output.slice(at + DYLD_ENV_ENTITLEMENT.length),
  );
  return (value?.[1] ?? value?.[2]) !== "true";
}

/** True when only this user could have written the entry at `stats`. */
function privateTo(stats: Stats, isType: boolean): boolean {
  const uid = process.getuid?.();
  return isType && (uid === undefined || stats.uid === uid) && (stats.mode & 0o022) === 0;
}

async function ensurePrivateDir(directory: string): Promise<void> {
  try {
    await mkdir(directory, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const stats = await lstat(directory);
  if (!privateTo(stats, stats.isDirectory())) throw new Error("NATIVE_PREVIEW_FAILED");
}

/**
 * `helper`, or a re-signed copy that `simctl spawn` can launch: the packaged app signs it with the
 * hardened runtime, under which it aborts inside the Simulator. Never throws.
 */
export async function launchableHelper(
  helper: string,
  deps: LaunchableHelperDeps = {},
): Promise<string> {
  const codesign = deps.codesign ?? runCodesign;
  try {
    const probe = await codesign(["-d", "--verbose=2", "--entitlements", "-", helper]);
    if (probe.status !== 0 || !dropsDyldEnvironment(probe.output)) return helper;
    // Keyed by content, so a different build never reuses another's copy.
    const digest = createHash("sha256")
      .update(await readFile(helper))
      .digest("hex")
      .slice(0, 32);
    const userRoot = path.join(tmpdir(), `amble-serve-sim-${process.getuid?.() ?? "user"}`);
    const root = deps.cacheDir ?? userRoot;
    const directory = path.join(root, digest);
    await ensurePrivateDir(root);
    await ensurePrivateDir(directory);
    const copy = path.join(directory, path.basename(helper));
    const existing = await lstat(copy).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (existing) return privateTo(existing, existing.isFile()) ? copy : helper;
    // Sign in a private scratch directory and rename into place, so nobody launches half a copy.
    const scratch = await mkdtemp(path.join(directory, ".tmp-"));
    try {
      const staged = path.join(scratch, path.basename(helper));
      await copyFile(helper, staged);
      await chmod(staged, 0o755);
      if ((await codesign(["-f", "-s", "-", staged])).status !== 0) return helper;
      await rename(staged, copy);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
    return copy;
  } catch {
    return helper;
  }
}
