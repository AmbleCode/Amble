import path from "node:path";

export function deepSeekCommand(
  entrypoint: string | undefined,
  nodeExecutable: string,
): readonly [string, ...string[]] {
  if (!entrypoint || !path.isAbsolute(entrypoint)) {
    throw new Error(
      "Set AMBLE_DSH_ENTRYPOINT on the host to the absolute path of the pinned @deepseek-ai/dsh lib/bin.js, then restart the host before enabling this plugin.",
    );
  }
  return [nodeExecutable, entrypoint, "--profile", "acp"];
}
