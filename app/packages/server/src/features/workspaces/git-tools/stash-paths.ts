/** Host-generated stash paths only. No patch or path selection comes from the caller. */
export interface StashPathPorts {
  git(args: string[], maxBytes: number): Promise<string>;
}
const oid = /^[a-f0-9]{40,64}$/;
function fail(): never {
  throw new Error("GIT_TOOLS_INVALID_STASH");
}
function changedPaths(text: string): string[] {
  const fields = text.split("\0");
  const result: string[] = [];
  for (let i = 0; i < fields.length && fields[i]; i++) {
    const status = fields[i]!;
    if (!/^(?:[AMDUT]|[RC]\d{1,3})$/.test(status)) fail();
    const first = fields[++i];
    if (!first) fail();
    result.push(first);
    if (/^[RC]/.test(status)) {
      const second = fields[++i];
      if (!second) fail();
      result.push(second);
    }
  }
  return result;
}
export function stashCreateAffectedPaths(
  files: readonly {
    path: string;
    originalPath?: string;
    indexStatus: string;
    workingStatus: string;
  }[],
  includeUntracked: boolean,
): string[] {
  return [
    ...new Set(
      files
        .filter((file) => includeUntracked || file.indexStatus !== "?")
        .flatMap((file) => (file.originalPath ? [file.path, file.originalPath] : [file.path])),
    ),
  ];
}
export async function stashRestoreAffectedPaths(
  selectedOid: string,
  ports: StashPathPorts,
): Promise<string[]> {
  if (!oid.test(selectedOid)) fail();
  const parents = async (commit: string) => {
    const text = (
      await ports.git(
        ["show", "--no-show-signature", "--no-patch", "--format=%P", commit, "--"],
        4096,
      )
    ).trim();
    const values = text ? text.split(" ") : [];
    if (values.some((value) => !oid.test(value))) fail();
    return values;
  };
  const actual = await parents(selectedOid);
  if (actual.length !== 2 && actual.length !== 3) fail();
  const [base, index, untracked] = actual;
  const indexParents = await parents(index!);
  if (indexParents.length !== 1 || indexParents[0] !== base) fail();
  if (untracked && (await parents(untracked)).length) fail();
  const paths = [
    ...changedPaths(
      await ports.git(
        [
          "diff-tree",
          "--no-commit-id",
          "-r",
          "-M",
          "--name-status",
          "-z",
          "--no-ext-diff",
          "--no-textconv",
          base!,
          index!,
          "--",
        ],
        1048576,
      ),
    ),
    ...changedPaths(
      await ports.git(
        [
          "diff-tree",
          "--no-commit-id",
          "-r",
          "-M",
          "--name-status",
          "-z",
          "--no-ext-diff",
          "--no-textconv",
          base!,
          selectedOid,
          "--",
        ],
        1048576,
      ),
    ),
  ];
  if (untracked)
    paths.push(
      ...changedPaths(
        await ports.git(
          [
            "diff-tree",
            "--root",
            "--no-commit-id",
            "-r",
            "--name-status",
            "-z",
            "--no-ext-diff",
            "--no-textconv",
            untracked,
            "--",
          ],
          1048576,
        ),
      ),
    );
  const unique = [...new Set(paths)];
  if (unique.length > 10000 || Buffer.byteLength(JSON.stringify(unique)) > 1048576)
    throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
  return unique;
}
