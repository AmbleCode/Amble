import path from "node:path";
import { realpath, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { assertDeveloperSourceAccess } from "../../../server/file-explorer/service.js";

export interface NativeBuildDiagnosticPathOptions {
  root: string;
  signal: AbortSignal;
  authorize(): boolean;
}

function validCandidate(candidate: string): boolean {
  return (
    Boolean(candidate) &&
    candidate.length <= 8192 &&
    Array.from(candidate).every(
      (character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
    )
  );
}

function projectRelative(relative: string): boolean {
  return (
    Boolean(relative) &&
    !path.isAbsolute(relative) &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !relative.startsWith("../../")
  );
}

/** Name-only admission through the existing source gateway; never reads source content. */
export function createNativeBuildDiagnosticPathAdmission(
  options: NativeBuildDiagnosticPathOptions,
) {
  const root = path.resolve(options.root);
  let pinnedRoot: string | undefined;
  let pinnedIdentity: string | undefined;
  const allowed = () => !options.signal.aborted && options.authorize();
  return async (candidate: string): Promise<string | null> => {
    try {
      if (!allowed() || !validCandidate(candidate)) return null;
      const canonicalRoot = await realpath(root);
      const rootStat = await stat(canonicalRoot, { bigint: true });
      const identity = `${rootStat.dev}:${rootStat.ino}`;
      if (
        !allowed() ||
        !rootStat.isDirectory() ||
        (pinnedRoot && pinnedRoot !== canonicalRoot) ||
        (pinnedIdentity && pinnedIdentity !== identity)
      )
        return null;
      pinnedRoot = canonicalRoot;
      pinnedIdentity = identity;
      const input = candidate.startsWith("file:") ? fileURLToPath(candidate) : candidate;
      if (input.split(/[\\/]/u).some((part) => part === "..")) return null;
      const absolute = path.resolve(root, input);
      const relative = path.relative(root, absolute);
      if (!projectRelative(relative)) return null;
      const relativePath = relative.split(path.sep).join("/");
      await assertDeveloperSourceAccess({ root, relativePath }, false, Number.POSITIVE_INFINITY);
      const canonicalFile = await realpath(absolute);
      const canonicalRelative = path
        .relative(canonicalRoot, canonicalFile)
        .split(path.sep)
        .join("/");
      if (!projectRelative(canonicalRelative)) return null;
      await assertDeveloperSourceAccess(
        { root, relativePath: canonicalRelative },
        false,
        Number.POSITIVE_INFINITY,
      );
      const finalRootStat = await stat(root, { bigint: true });
      if (
        !allowed() ||
        (await realpath(root)) !== pinnedRoot ||
        `${finalRootStat.dev}:${finalRootStat.ino}` !== pinnedIdentity ||
        canonicalRelative.length > 512
      )
        return null;
      return canonicalRelative;
    } catch {
      return null;
    }
  };
}
