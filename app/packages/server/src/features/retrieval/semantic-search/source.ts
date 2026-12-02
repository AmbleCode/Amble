import path from "node:path";
import {
  assertDeveloperSourceAccess,
  readExplorerFile,
  getExplorerFileVersion,
} from "../../../server/file-explorer/service.js";
import { isDeveloperSourcePath } from "../../../server/file-explorer/developer-source-policy.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  SemanticSearchError,
  type SemanticSearchAccess,
  type SemanticSearchResponse,
} from "./contracts.js";

export function allowedSemanticPath(value: string) {
  return (
    value.length <= 240 &&
    isDeveloperSourcePath(value) &&
    !value
      .split("/")
      .some(
        (part) =>
          part.startsWith(".") ||
          /^(?:private|vendor|pods|bower_components|site-packages|__generated__|__pycache__|venv|target|out|output|tmp|temp|logs|artifacts|ui-scrapbook)$/i.test(
            part,
          ),
      ) &&
    !/(?:lock\.(?:json|yaml)|\.lock|\.min\.[jc]s|\.generated\.[jt]s|\.map)$/i.test(value)
  );
}
export async function authorize(
  access: SemanticSearchAccess | null,
  signal?: AbortSignal,
  file?: string,
) {
  if (signal?.aborted)
    throw new SemanticSearchError(
      signal.reason?.name === "TimeoutError"
        ? "SEMANTIC_SEARCH_TIMEOUT"
        : "SEMANTIC_SEARCH_CANCELLED",
    );
  if (
    !access ||
    !(await access.authorize()) ||
    (file !== undefined &&
      (!allowedSemanticPath(file) || (access.authorizePath && !(await access.authorizePath(file)))))
  )
    throw new SemanticSearchError("SEMANTIC_SEARCH_DENIED");
  if (signal?.aborted)
    throw new SemanticSearchError(
      signal.reason?.name === "TimeoutError"
        ? "SEMANTIC_SEARCH_TIMEOUT"
        : "SEMANTIC_SEARCH_CANCELLED",
    );
}
/** Git's maintained ignore implementation; no source execution or custom glob parser. */
export async function collectSources(access: SemanticSearchAccess, signal: AbortSignal) {
  await authorize(access, signal);
  const listed = await runGitCommand(
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "."],
    {
      cwd: access.root,
      signal,
      timeout: 10_000,
      maxOutputBytes: 512 * 1024,
      envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
    },
  );
  if (listed.truncated) throw new SemanticSearchError("SEMANTIC_SEARCH_DISCOVERY_LIMIT");
  const paths = [
    ...new Set(listed.stdout.split("\0").filter((file) => allowedSemanticPath(file))),
  ].sort();
  let ignored = new Set<string>();
  if (paths.length) {
    const checked = await runGitCommand(["check-ignore", "--no-index", "--stdin", "-z"], {
      cwd: access.root,
      input: paths.join("\0") + "\0",
      signal,
      timeout: 10_000,
      maxOutputBytes: 512 * 1024,
      acceptExitCodes: [0, 1],
      envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
    });
    if (checked.truncated) throw new SemanticSearchError("SEMANTIC_SEARCH_DISCOVERY_LIMIT");
    ignored = new Set(checked.stdout.split("\0"));
  }
  await authorize(access, signal);
  return paths.filter((file) => !ignored.has(file));
}
export async function readSource(
  access: SemanticSearchAccess,
  file: string,
  signal: AbortSignal,
  maxBytes = 65536,
) {
  await authorize(access, signal, file);
  try {
    await assertDeveloperSourceAccess(
      { root: access.root, relativePath: file },
      false,
      maxBytes,
      true,
    );
    const source = await readExplorerFile({ root: access.root, relativePath: file, maxBytes });
    await authorize(access, signal, file);
    if (source.kind !== "text" || source.content === undefined || !source.revision)
      throw new Error();
    return { text: source.content, revision: source.revision, size: source.size };
  } catch (error) {
    if (error instanceof SemanticSearchError) throw error;
    throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_UNAVAILABLE");
  }
}
export async function currentRevision(
  access: SemanticSearchAccess,
  file: string,
  signal: AbortSignal,
) {
  await authorize(access, signal, file);
  await assertDeveloperSourceAccess({ root: access.root, relativePath: file }, false, 65536, true);
  const result = await getExplorerFileVersion({ root: access.root, relativePath: file });
  await authorize(access, signal, file);
  return result.status === "ready" ? result.revision : null;
}
/** Final transport validation reads metadata only; it never embeds or mutates an index. */
export async function assertResponseSourcesCurrent(
  access: SemanticSearchAccess,
  response: SemanticSearchResponse,
  signal: AbortSignal,
) {
  if (!response.results?.length) return;
  const admitted = new Set(await collectSources(access, signal));
  for (const result of response.results) {
    if (!admitted.has(result.path)) throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
    try {
      if ((await currentRevision(access, result.path, signal)) !== result.revision)
        throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
    } catch (error) {
      if (error instanceof SemanticSearchError) throw error;
      throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
    }
  }
}
export function cacheIdentity(access: SemanticSearchAccess) {
  return `${access.projectId}\0${path.resolve(access.root)}`;
}
