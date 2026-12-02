import path from "node:path";
import { realpath } from "node:fs/promises";
import {
  readBoundedExplorerFile,
  resolveExplorerFilePath,
} from "../../../server/file-explorer/service.js";
import type { AndroidFilesystemGateway } from "./android-adapter.js";

/** Adapter over the existing filesystem gateway, scoped to one approved source or managed root. */
export function createNativeMetadataGateway(
  root: string,
  authorize: () => boolean,
): AndroidFilesystemGateway {
  const scopedRoot = path.resolve(root);
  let pinnedRoot: string | undefined;
  const relative = async (candidate: string): Promise<{ root: string; relativePath: string }> => {
    if (!authorize() || !path.isAbsolute(candidate)) throw new Error("NATIVE_TARGET_DENIED");
    const canonicalRoot = await realpath(scopedRoot);
    if (pinnedRoot && canonicalRoot !== pinnedRoot) throw new Error("NATIVE_TARGET_DENIED");
    pinnedRoot = canonicalRoot;
    if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
    let value = path.relative(scopedRoot, candidate);
    if (path.isAbsolute(value) || value === ".." || value.startsWith(`..${path.sep}`))
      value = path.relative(canonicalRoot, candidate);
    if (path.isAbsolute(value) || value === ".." || value.startsWith(`..${path.sep}`))
      throw new Error("NATIVE_TARGET_DENIED");
    return { root: canonicalRoot, relativePath: value || "." };
  };
  return {
    async realpath(candidate) {
      try {
        const resolved = await resolveExplorerFilePath(await relative(candidate));
        const canonical = await realpath(resolved);
        if (!authorize()) throw new Error();
        return canonical;
      } catch {
        return null;
      }
    },
    async readFile(candidate, maxBytes) {
      try {
        const bytes = await readBoundedExplorerFile(await relative(candidate), maxBytes);
        if (!authorize()) throw new Error();
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new Error("NATIVE_TARGET_DENIED");
      }
    },
  };
}
