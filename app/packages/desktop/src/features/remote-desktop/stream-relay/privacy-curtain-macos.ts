import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import { createPrivacyCurtain, type PrivacyCurtain } from "./privacy-curtain.js";

/** The bundled helper's path; packaged builds carry it beside the input helper. */
export function macPrivacyCurtainHelperPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "native-privacy-curtain", "amble-curtain")
    : join(app.getAppPath(), "toolchain", "native-privacy-curtain", "runtime", "amble-curtain");
}

/**
 * macOS only. Returns null when the helper is not part of this build, so the host never
 * advertises a cover it cannot apply.
 */
export function createMacPrivacyCurtain(
  options: { helperPath?: string; exists?: (path: string) => boolean } = {},
): PrivacyCurtain | null {
  let helperPath: string;
  try {
    helperPath = options.helperPath ?? macPrivacyCurtainHelperPath();
  } catch {
    return null;
  }
  if (!(options.exists ?? existsSync)(helperPath)) return null;
  return createPrivacyCurtain({
    spawnHelper: () => spawn(helperPath, [], { stdio: ["pipe", "pipe", "ignore"] }),
  });
}
