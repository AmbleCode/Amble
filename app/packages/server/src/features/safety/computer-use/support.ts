import * as os from "node:os";

/** The bundled helper declares `LSMinimumSystemVersion 14.0`. */
export const COMPUTER_USE_MINIMUM_MACOS = "14.0";

/**
 * Darwin kernel 23 is macOS 14; each macOS major advances the kernel by one.
 * Amble still supports macOS 13, so the helper's own minimum has to become a
 * feature gate rather than an install-time surprise.
 */
export const MIN_DARWIN_KERNEL_MAJOR = 23;

export interface ComputerUseSupport {
  supported: boolean;
  /** Present when unsupported: the macOS version the helper requires. */
  minimumMacosVersion?: string;
}

interface SupportInput {
  platform?: NodeJS.Platform;
  /** `os.release()`, for example `23.6.0`. */
  release?: string;
}

/**
 * Gate desktop control to platforms the bundled helper can actually run on.
 * Fail closed when the Darwin kernel cannot be parsed: shipping a switch that
 * cannot work is worse than reporting the requirement.
 */
export function resolveComputerUseSupport(input: SupportInput = {}): ComputerUseSupport {
  const platform = input.platform ?? process.platform;
  if (platform !== "darwin") return { supported: true };

  const release = input.release ?? os.release();
  const major = Number.parseInt(release.split(".")[0] ?? "", 10);
  if (Number.isInteger(major) && major >= MIN_DARWIN_KERNEL_MAJOR) return { supported: true };
  return { supported: false, minimumMacosVersion: COMPUTER_USE_MINIMUM_MACOS };
}
