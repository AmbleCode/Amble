import { realpath } from "node:fs/promises";
import path from "node:path";

/** Managed build outputs may not exist yet. Resolve every existing ancestor, including
 * macOS /var aliases, before checking containment. Revalidate the completed artifact
 * through the host gateway before installation; this is not source authorization. */
export async function resolveNativeArtifactLocation(
  root: string,
  candidate: string,
): Promise<string> {
  try {
    if (!path.isAbsolute(root) || !path.isAbsolute(candidate) || candidate.includes("\0"))
      throw new Error();
    const canonicalRoot = await realpath(root);
    let ancestor = candidate;
    const suffix: string[] = [];
    let canonical: string;
    for (;;) {
      try {
        canonical = await realpath(ancestor);
        break;
      } catch (error) {
        if (
          (error as NodeJS.ErrnoException).code !== "ENOENT" ||
          path.dirname(ancestor) === ancestor
        )
          throw error;
        suffix.unshift(path.basename(ancestor));
        ancestor = path.dirname(ancestor);
      }
    }
    const resolved = path.join(canonical, ...suffix);
    const relative = path.relative(canonicalRoot, resolved);
    if (
      !relative ||
      path.isAbsolute(relative) ||
      relative === ".." ||
      relative.startsWith(`..${path.sep}`)
    )
      throw new Error();
    return resolved;
  } catch {
    throw new Error("NATIVE_ARTIFACT_PATH_DENIED");
  }
}
