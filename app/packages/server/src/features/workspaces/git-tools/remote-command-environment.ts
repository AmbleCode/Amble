import { createHash } from "node:crypto";
import {
  resolveGitCommandEnvironment,
  type GitCommandOptions,
} from "../../../utils/run-git-command.js";

/** Private remote proof only; this adds no environment policy to other Git families. */
export function remoteCommandEnvironmentIdentity(
  options: Pick<GitCommandOptions, "env" | "envOverlay">,
  resolve = resolveGitCommandEnvironment,
): string {
  const environment = resolve(options);
  const canonical = (key: string) => (process.platform === "win32" ? key.toUpperCase() : key);
  for (const [key, value] of Object.entries(environment)) {
    const name = canonical(key);
    if (
      (name === "GIT_CONFIG" && value !== "") ||
      name === "GIT_CONFIG_COUNT" ||
      name === "GIT_CONFIG_PARAMETERS"
    ) {
      throw new Error("GIT_TOOLS_REMOTE_PUBLICATION_CONFIG_UNAVAILABLE");
    }
  }
  const entries = Object.entries(environment).sort(([left], [right]) => {
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex");
}
