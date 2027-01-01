import { execFileSync } from "node:child_process";

/** The 8.3 spelling of a Windows path, unchanged on a volume that does not generate short names. */
export function shortPath(path: string): string {
  return execFileSync("cmd.exe", ["/d", "/c", `for %I in ("${path}") do @echo %~sI`], {
    encoding: "utf8",
    windowsVerbatimArguments: true,
  }).trim();
}
