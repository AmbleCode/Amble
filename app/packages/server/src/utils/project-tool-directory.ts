import { existsSync } from "node:fs";
import path from "node:path";
import { chooseToolDirectory } from "@getpaseo/protocol/project-data-folder";

/** `.amble`, or `.lyre` for a project whose toolchain an earlier build installed there. */
export function projectToolDirectory(root: string): string {
  return chooseToolDirectory((relativePath) => existsSync(path.join(root, relativePath)));
}
