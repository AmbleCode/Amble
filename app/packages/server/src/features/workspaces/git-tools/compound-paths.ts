import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import path from "node:path";
import type { GitToolsOperation, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import { stashRestoreAffectedPaths } from "./stash-paths.js";

export type CompoundOperation = Extract<
  GitToolsOperation,
  { kind: "reset" | "merge" | "rebase" | "cherryPick" | "revert" | "continue" | "abort" }
>;
const markerNames = [
  "ORIG_HEAD",
  "MERGE_HEAD",
  "MERGE_AUTOSTASH",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "sequencer/head",
  "sequencer/abort-safety",
  "sequencer/todo",
  "rebase-merge/orig-head",
  "rebase-merge/onto",
  "rebase-merge/head-name",
  "rebase-merge/stopped-sha",
  "rebase-merge/done",
  "rebase-merge/git-rebase-todo",
  "rebase-merge/autostash",
  "rebase-merge/amend",
  "rebase-apply/orig-head",
  "rebase-apply/onto",
  "rebase-apply/head-name",
  "rebase-apply/original-commit",
  "rebase-apply/next",
  "rebase-apply/last",
  "rebase-apply/autostash",
] as const;
export interface CompoundMarkers {
  digest: string;
  values: Record<string, string | null>;
}
export async function readCompoundMarkers(gitDir: string): Promise<CompoundMarkers> {
  const values: Record<string, string | null> = {};
  for (const directory of ["sequencer", "rebase-merge", "rebase-apply"]) {
    try {
      const stat = await lstat(path.join(gitDir, directory), { bigint: true });
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new Error("GIT_TOOLS_METADATA_DENIED");
      values[`directory:${directory}`] = JSON.stringify([
        String(stat.dev),
        String(stat.ino),
        String(stat.mtimeNs),
        String(stat.ctimeNs),
      ]);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      values[`directory:${directory}`] = null;
    }
  }
  for (const name of markerNames) {
    try {
      const stat = await lstat(path.join(gitDir, name));
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
        throw new Error("GIT_TOOLS_METADATA_DENIED");
      values[name] = Buffer.from(
        await readBoundedExplorerFile({ root: gitDir, relativePath: name }, 1048576),
      ).toString("utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      values[name] = null;
    }
  }
  return { values, digest: createHash("sha256").update(JSON.stringify(values)).digest("hex") };
}
export interface CompoundPorts {
  git(args: string[], maxBytes?: number): Promise<string>;
}
export interface CompoundPlan {
  paths: string[];
  refs: { ref: string; oid: string }[];
  markerDigest: string;
}
function unsupported(): never {
  throw new Error("GIT_TOOLS_COMPOUND_STATE_UNSUPPORTED");
}
const fullOid = /^[a-f0-9]{40,64}$/;
export async function planCompoundPaths(
  operation: CompoundOperation,
  current: GitToolsSnapshot,
  markers: CompoundMarkers,
  ports: CompoundPorts,
): Promise<CompoundPlan> {
  const paths = new Set<string>();
  const refs: CompoundPlan["refs"] = [];
  const comparisonTrees = new Set<string>(current.head ? [current.head] : []);
  const git = (args: string[]) => ports.git(args, 1048576);
  const resolve = async (ref: string) => {
    const oid = (
      await ports.git(["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], 4096)
    ).trim();
    if (!fullOid.test(oid)) unsupported();
    refs.push({ ref, oid });
    return oid;
  };
  const names = (raw: string, admitNames = true) => {
    const fields = raw.split("\0");
    const rows: { from?: string; to: string }[] = [];
    for (let i = 0; i < fields.length && fields[i]; i++) {
      const status = fields[i]!;
      if (!/^(?:[AMDUT]|[RC]\d{1,3})$/.test(status)) unsupported();
      const first = fields[++i];
      if (!first) unsupported();
      if (admitNames) paths.add(first);
      if (/^[RC]/.test(status)) {
        const second = fields[++i];
        if (!second) unsupported();
        if (admitNames) paths.add(second);
        rows.push({ from: first, to: second });
      } else rows.push({ to: first });
    }
    return rows;
  };
  const difference = async (from: string | null, to: string, admitNames = true) => {
    const rows = names(
      await git(
        from
          ? [
              "diff-tree",
              "--no-commit-id",
              "-r",
              "-M",
              "--name-status",
              "-z",
              "--no-ext-diff",
              "--no-textconv",
              from,
              to,
              "--",
            ]
          : [
              "diff-tree",
              "--root",
              "--no-commit-id",
              "-r",
              "--name-status",
              "-z",
              "--no-ext-diff",
              "--no-textconv",
              to,
              "--",
            ],
      ),
      admitNames,
    );
    // Directory rename detection can relocate files added on the other side.
    const mappings = rows
      .filter((row) => row.from)
      .map((row) => ({ from: path.posix.dirname(row.from!), to: path.posix.dirname(row.to) }))
      .filter((row) => row.from !== "." && row.from !== row.to);
    if (admitNames && mappings.length)
      for (const tree of comparisonTrees) {
        const actualNames = (await git(["ls-tree", "-r", "--name-only", "-z", tree, "--"]))
          .split("\0")
          .filter(Boolean);
        for (const mapping of mappings)
          for (const name of actualNames.filter((candidateName) =>
            candidateName.startsWith(mapping.from + "/"),
          )) {
            paths.add(name);
            paths.add(mapping.to + name.slice(mapping.from.length));
          }
      }
    return rows;
  };
  const currentSideRelocations = async (
    base: string,
    incoming: { from?: string; to: string }[],
  ) => {
    const relocateIncoming = (fromDir: string, toDir: string): void => {
      for (const change of incoming)
        for (const name of [change.from, change.to].filter((value): value is string => !!value))
          if (name.startsWith(fromDir + "/")) {
            paths.add(name);
            paths.add(toDir + name.slice(fromDir.length));
          }
    };
    for (const tree of comparisonTrees) {
      const currentChanges = await difference(base, tree, false);
      for (const row of currentChanges.filter((change) => change.from)) {
        const fromDir = path.posix.dirname(row.from!),
          toDir = path.posix.dirname(row.to);
        if (fromDir === "." || fromDir === toDir) continue;
        relocateIncoming(fromDir, toDir);
      }
    }
  };
  const parents = async (commit: string) => {
    const values = (await ports.git(["rev-list", "--parents", "-n", "1", commit, "--"], 4096))
      .trim()
      .split(" ");
    if (values[0] !== commit || values.some((value) => !fullOid.test(value))) unsupported();
    return values.slice(1);
  };
  const replay = async (commit: string, mainline?: number, reverse = false) => {
    const actual = await parents(commit);
    if (actual.length > 1 && (!mainline || mainline > actual.length)) unsupported();
    if (mainline && actual.length < 2) unsupported();
    const parent = actual.length ? actual[(mainline ?? 1) - 1]! : null;
    const incoming =
      reverse && parent ? await difference(commit, parent) : await difference(parent, commit);
    const base = reverse ? commit : parent;
    if (base) await currentSideRelocations(base, incoming);
  };
  const staged = async () => {
    names(
      await git(
        current.head
          ? ["diff", "--cached", "--name-status", "-z", "-M", current.head, "--"]
          : ["diff", "--cached", "--name-status", "-z", "--"],
      ),
    );
    for (const file of current.files.filter(
      (candidateFile) => candidateFile.indexStatus !== " " && candidateFile.indexStatus !== "?",
    )) {
      paths.add(file.path);
      if (file.originalPath) paths.add(file.originalPath);
    }
  };
  const trackedWorking = () => {
    for (const file of current.files.filter((candidateFile) => candidateFile.indexStatus !== "?")) {
      paths.add(file.path);
      if (file.originalPath) paths.add(file.originalPath);
    }
  };
  const hard = async (target: string) => {
    names(await git(["diff", "--cached", "--name-status", "-z", "-M", target, "--"]));
    names(await git(["diff", "--name-status", "-z", "-M", target, "--"]));
    trackedWorking();
    const targets = (await git(["ls-tree", "-r", "--name-only", "-z", target, "--"]))
      .split("\0")
      .filter(Boolean);
    for (const file of current.files.filter((candidateFile) => candidateFile.indexStatus === "?"))
      if (
        targets.some(
          (targetPath) =>
            targetPath === file.path ||
            targetPath.startsWith(file.path + "/") ||
            file.path.startsWith(targetPath + "/"),
        )
      )
        paths.add(file.path);
  };
  const oidMarker = (name: string) => {
    const value = markers.values[name]?.trim();
    if (!value || !fullOid.test(value)) unsupported();
    return value;
  };
  const todo = async (text: string | null, command: "pick" | "revert") => {
    if (text === null) unsupported();
    const lines = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));
    if (lines.length > 200) unsupported();
    for (const line of lines) {
      const match = /^(pick|revert) ([a-f0-9]{7,64})(?:\s|$)/.exec(line);
      if (!match || match[1] !== command) unsupported();
      await replay(await resolve(match[2]!), undefined, command === "revert");
    }
  };
  if (operation.kind === "reset") {
    if (operation.mode !== "soft") {
      const target = await resolve(operation.ref);
      if (operation.mode === "hard") await hard(target);
      else {
        names(await git(["diff", "--cached", "--name-status", "-z", "-M", target, "--"]));
        await staged();
      }
    }
  } else if (operation.kind === "cherryPick" || operation.kind === "revert")
    await replay(await resolve(operation.ref), operation.mainline, operation.kind === "revert");
  else if (operation.kind === "merge") {
    const planMerge = async (): Promise<void> => {
      const target = await resolve(operation.ref);
      if (!current.head) await difference(null, target);
      else {
        const bases = (await ports.git(["merge-base", "--all", current.head, target], 4096))
          .trim()
          .split("\n");
        if (!bases.length || bases.some((base) => !fullOid.test(base))) unsupported();
        for (const base of bases) {
          const incoming = await difference(base, target);
          await currentSideRelocations(base, incoming);
        }
      }
    };
    await planMerge();
  } else if (operation.kind === "rebase") {
    const planRebase = async (): Promise<void> => {
      if (!current.head) unsupported();
      const target = await resolve(operation.ref);
      comparisonTrees.add(target);
      await difference(current.head, target);
      const commits = (
        await git(["rev-list", "--reverse", "--topo-order", `${target}..${current.head}`, "--"])
      )
        .trim()
        .split("\n")
        .filter(Boolean);
      if (commits.length > 200 || commits.some((commit) => !fullOid.test(commit))) unsupported();
      for (const commit of commits) {
        if ((await parents(commit)).length > 1) unsupported();
        await replay(commit);
      }
    };
    await planRebase();
  } else if (operation.kind === "continue" || operation.kind === "abort") {
    const planContinuation = async (): Promise<void> => {
      if (!current.head) unsupported();
      if (operation.kind === "abort") {
        let target = current.head;
        if (operation.operation === "merge") target = oidMarker("ORIG_HEAD");
        else if (operation.operation === "rebase") target = oidMarker("rebase-merge/orig-head");
        else if (markers.values["sequencer/head"]) target = oidMarker("sequencer/head");
        await hard(target);
      } else {
        await staged();
        if (operation.operation === "merge") {
          const heads = markers.values.MERGE_HEAD?.trim().split("\n") ?? [];
          if (!heads.length || heads.length > 16 || heads.some((head) => !fullOid.test(head)))
            unsupported();
        } else if (operation.operation === "rebase") {
          if (markers.values["rebase-apply/orig-head"] !== null) unsupported();
          await replay(oidMarker("rebase-merge/stopped-sha"));
          await todo(markers.values["rebase-merge/git-rebase-todo"] ?? null, "pick");
        } else {
          await replay(
            oidMarker(operation.operation === "revert" ? "REVERT_HEAD" : "CHERRY_PICK_HEAD"),
            undefined,
            operation.operation === "revert",
          );
          if (markers.values["sequencer/todo"] !== null)
            await todo(
              markers.values["sequencer/todo"] ?? null,
              operation.operation === "revert" ? "revert" : "pick",
            );
        }
      }
      const admitAutostash = async (): Promise<void> => {
        for (const key of ["MERGE_AUTOSTASH", "rebase-merge/autostash", "rebase-apply/autostash"])
          if (markers.values[key])
            for (const affected of await stashRestoreAffectedPaths(oidMarker(key), {
              git: ports.git,
            }))
              paths.add(affected);
      };
      await admitAutostash();
    };
    await planContinuation();
  }
  const result = [...paths];
  if (result.length > 10000 || Buffer.byteLength(JSON.stringify(result)) > 1048576)
    throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
  return { paths: result, refs, markerDigest: markers.digest };
}
