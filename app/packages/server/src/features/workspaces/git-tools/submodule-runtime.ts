import path from "node:path";
import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { GitToolsPathSchema } from "@getpaseo/protocol/git-tools";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import { admitSubmoduleMetadata, type AdmittedSubmoduleMetadata } from "./submodule-metadata.js";
import {
  observeSubmodules,
  parseSubmoduleGitlinks,
  type SubmoduleObservation,
} from "./submodule-observations.js";
import {
  SubmoduleDetails,
  type SubmoduleContext,
  type SubmodulePorts,
  type SubmoduleSelection,
  type SubmoduleChildObservation,
} from "./submodule-details.js";

export interface SubmoduleRuntimePorts {
  signal: AbortSignal;
  authorize(context: SubmoduleContext, write: boolean): Promise<void>;
  path(context: SubmoduleContext, relative: string, write: boolean): Promise<void>;
  placement(context: SubmoduleContext, relative: string, write: boolean): Promise<void>;
  parentGit(
    context: SubmoduleContext,
    args: string[],
    accepted?: number[],
  ): Promise<{ stdout: string; exitCode: number | null }>;
  childGit(
    context: SubmoduleContext,
    metadata: AdmittedSubmoduleMetadata,
    args: string[],
    write: boolean,
    accepted?: number[],
    input?: string,
  ): Promise<{ stdout: string; exitCode: number | null }>;
  beforeWrite(context: SubmoduleContext): Promise<void>;
  /** Registry/path/lifetime only; no later Git observation after the complete-set fence. */
  finalAuthority(
    context: SubmoduleContext,
    selections: readonly SubmoduleSelection[],
    write: boolean,
  ): Promise<void>;
  maxResponseBytes?: number;
}
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
function paths(raw: string) {
  if (!raw) return [];
  if (!raw.endsWith("\0")) fail("SUBMODULE_INVALID_OBSERVATION");
  const result = raw.slice(0, -1).split("\0");
  if (result.length > 10000 || result.some((p) => !GitToolsPathSchema.safeParse(p).success))
    fail("OUTPUT_LIMIT");
  return result;
}

/** Fixed command/physical metadata composition. The outer service retains the common lease. */
export class SubmoduleRuntime {
  readonly details: SubmoduleDetails;
  constructor(private readonly ports: SubmoduleRuntimePorts) {
    const composed: SubmodulePorts = {
      maxResponseBytes: ports.maxResponseBytes,
      authorize: (context, write) => ports.authorize(context, write),
      parent: (context) => this.parent(context),
      child: (context, row) => this.child(context, row),
      authorizePath: (context, relative, write) => ports.path(context, relative, write),
      authorizePlacement: (context, relative, write) => ports.placement(context, relative, write),
      finalAuthority: (context, selections, write) =>
        ports.finalAuthority(context, selections, write),
      beforeWrite: (context) => ports.beforeWrite(context),
      verifyCommit: (context, selection, target) => this.verifyTarget(context, selection, target),
      changedPaths: async (context, selection, target) =>
        paths(
          (
            await this.command(
              context,
              selection.observation,
              [
                "--no-replace-objects",
                "diff-tree",
                "--no-commit-id",
                "-r",
                "--name-only",
                "--no-renames",
                "-z",
                selection.child.currentOid!,
                target,
                "--",
              ],
              false,
            )
          ).stdout,
        ),
      checkout: (context, selection, target) => this.checkout(context, selection, target),
    };
    this.details = new SubmoduleDetails(composed);
  }
  /** Snapshot status/diff may spawn Git children; admit their metadata before those commands. */
  async beforeParentInspection(context: SubmoduleContext): Promise<void> {
    const raw = await this.parent(context);
    for (const row of observeSubmodules(raw.config, raw.tree, raw.index)) {
      await this.ports.placement(context, row.path, false);
      if (!row.definition) {
        try {
          await lstat(path.join(context.cwd, row.path, ".git"));
        } catch (error) {
          if (error instanceof Error && "code" in error && error.code === "ENOENT") continue;
          fail("SUBMODULE_METADATA_DENIED");
        }
        fail("SUBMODULE_METADATA_DENIED");
      }
      if (!(await this.metadata(context, row))) continue;
      const index = (await this.command(context, row, ["ls-files", "--stage", "-z"], false)).stdout;
      if (parseSubmoduleGitlinks(index, "index").length) fail("SUBMODULE_RECURSION_UNAVAILABLE");
    }
    await this.admit(context);
  }
  private async admit(context: SubmoduleContext, write = false) {
    if (this.ports.signal.aborted) fail("DENIED");
    await this.ports.authorize(context, write);
    if (this.ports.signal.aborted) fail("DENIED");
  }
  private async verifyTarget(
    context: SubmoduleContext,
    selection: SubmoduleSelection,
    target: string,
  ) {
    const commit = await this.command(
      context,
      selection.observation,
      ["rev-parse", "--verify", "--quiet", "--end-of-options", `${target}^{commit}`],
      false,
      [0, 1],
    );
    if (commit.exitCode !== 0 || commit.stdout.trim() !== target) return false;
    const tree = await this.command(
      context,
      selection.observation,
      ["ls-tree", "-r", "-t", "-z", target, "--"],
      false,
      [0, 128],
    );
    if (tree.exitCode !== 0 || (tree.stdout && !tree.stdout.endsWith("\0"))) return false;
    const records = tree.stdout ? tree.stdout.slice(0, -1).split("\0") : [];
    if (records.length > 10000) fail("OUTPUT_LIMIT");
    const expected = new Map<string, string>();
    for (const record of records) {
      const tab = record.indexOf("\t"),
        header = record.slice(0, tab).split(" ");
      if (
        tab < 0 ||
        header.length !== 3 ||
        !oid.test(header[2] ?? "") ||
        !GitToolsPathSchema.safeParse(record.slice(tab + 1)).success
      )
        fail("SUBMODULE_INVALID_OBSERVATION");
      if (header[0] === "160000") fail("SUBMODULE_RECURSION_UNAVAILABLE");
      const type = this.treeEntryType(header[0]!);
      if (!type || header[1] !== type) fail("SUBMODULE_INVALID_OBSERVATION");
      expected.set(header[2]!, type);
    }
    if (!expected.size) return true;
    const checked = await this.command(
      context,
      selection.observation,
      ["cat-file", "--batch-check=%(objectname) %(objecttype)"],
      false,
      undefined,
      [...expected.keys()].join("\n") + "\n",
    );
    const lines = checked.stdout.trimEnd().split("\n");
    return (
      lines.length === expected.size &&
      lines.every((line, index) => {
        const object = [...expected.keys()][index]!;
        return line === `${object} ${expected.get(object)}`;
      })
    );
  }
  private treeEntryType(mode: string) {
    if (mode === "040000") return "tree";
    if (["100644", "100755", "120000"].includes(mode)) return "blob";
    return null;
  }
  private async configBytes(context: SubmoduleContext): Promise<Uint8Array | null> {
    // This one fixed file is private structured repository metadata. Its raw
    // contents/URLs never use a source-file response or confer child permission.
    await this.admit(context);
    let stat;
    try {
      stat = await lstat(path.join(context.cwd, ".gitmodules"));
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
      fail("SUBMODULE_METADATA_DENIED");
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 1048576)
      fail("SUBMODULE_METADATA_DENIED");
    const bytes = await readBoundedExplorerFile(
      { root: context.cwd, relativePath: ".gitmodules" },
      1048576,
    );
    await this.admit(context);
    return bytes;
  }
  private async parent(context: SubmoduleContext) {
    await this.admit(context);
    const before = await this.configBytes(context);
    const config =
      before === null
        ? ""
        : (
            await this.ports.parentGit(context, [
              "config",
              "--no-includes",
              "--null",
              "--file",
              path.join(context.cwd, ".gitmodules"),
              "--list",
            ])
          ).stdout;
    const index = (await this.ports.parentGit(context, ["ls-files", "--stage", "-z"])).stdout;
    const tree = context.head
      ? (
          await this.ports.parentGit(context, [
            "--no-replace-objects",
            "ls-tree",
            "-r",
            "-z",
            context.head,
            "--",
          ])
        ).stdout
      : "";
    const current =
      (
        await this.ports.parentGit(
          context,
          ["--no-replace-objects", "rev-parse", "--verify", "--quiet", "HEAD^{commit}"],
          [0, 1],
        )
      ).stdout.trim() || null;
    if (current !== context.head) fail("SUBMODULE_STALE_SELECTION");
    const after = await this.configBytes(context);
    if (
      (before === null) !== (after === null) ||
      (before && after && !Buffer.from(before).equals(Buffer.from(after)))
    )
      fail("SUBMODULE_STALE_SELECTION");
    await this.admit(context);
    return {
      config,
      tree,
      index,
      configurationIdentity: before === null ? "absent" : digest(before),
    };
  }
  private async metadata(context: SubmoduleContext, row: SubmoduleObservation) {
    if (!row.definition) return null;
    return admitSubmoduleMetadata(
      { parent: context, name: row.definition.name, path: row.path },
      {
        signal: this.ports.signal,
        admitParent: () => this.admit(context),
        authorizePath: (relative) => this.ports.placement(context, relative, false),
        configuredWorktree: async (gitDir) => {
          const result = await this.ports.parentGit(
            context,
            [
              "config",
              "--no-includes",
              "--null",
              "--file",
              path.join(gitDir, "config"),
              "--get",
              "core.worktree",
            ],
            [0, 1],
          );
          if (result.exitCode === 1) return null;
          if (!result.stdout.endsWith("\0") || result.stdout.slice(0, -1).includes("\0"))
            fail("SUBMODULE_METADATA_DENIED");
          return result.stdout.slice(0, -1);
        },
      },
    );
  }
  private async command(
    context: SubmoduleContext,
    row: SubmoduleObservation,
    args: string[],
    write: boolean,
    accepted?: number[],
    input?: string,
  ) {
    await this.admit(context, write);
    await this.ports.placement(context, row.path, write);
    const metadata = await this.metadata(context, row);
    if (!metadata) fail("SUBMODULE_NOT_INITIALIZED");
    await this.admit(context, write);
    const result = await this.ports.childGit(
      context,
      metadata,
      ["--no-lazy-fetch", "--no-replace-objects", ...args],
      write,
      accepted,
      input,
    );
    await this.admit(context, write);
    const after = await this.metadata(context, row);
    if (
      !after ||
      after.cwd !== metadata.cwd ||
      after.gitDir !== metadata.gitDir ||
      after.form !== metadata.form
    )
      fail("SUBMODULE_METADATA_DENIED");
    return result;
  }
  private async child(
    context: SubmoduleContext,
    row: SubmoduleObservation,
  ): Promise<SubmoduleChildObservation> {
    await this.admit(context);
    const metadata = await this.metadata(context, row);
    if (!metadata)
      return {
        metadata: null,
        checkout: row.definition ? "absent" : "unavailable",
        currentOid: null,
        dirty: null,
        stateKey: row.definition ? "absent" : "unconfigured",
        paths: [],
      };
    const index = (await this.command(context, row, ["ls-files", "--stage", "-z"], false)).stdout;
    // Nested module commands need their own recursive authority; no implicit child spawning.
    if (parseSubmoduleGitlinks(index, "index").length)
      return {
        metadata,
        checkout: "unavailable",
        currentOid: null,
        dirty: null,
        stateKey: digest(index),
        paths: [],
      };
    const files = paths(
      (
        await this.command(
          context,
          row,
          ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
          false,
        )
      ).stdout,
    );
    for (const relative of files) await this.ports.path(context, `${row.path}/${relative}`, false);
    const head =
      (
        await this.command(
          context,
          row,
          ["--no-replace-objects", "rev-parse", "--verify", "--quiet", "HEAD^{commit}"],
          false,
          [0, 1],
        )
      ).stdout.trim() || null;
    if (head !== null && !oid.test(head)) fail("SUBMODULE_INVALID_OBSERVATION");
    const status = (
      await this.command(
        context,
        row,
        ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=all"],
        false,
      )
    ).stdout;
    const working = (
      await this.command(
        context,
        row,
        ["diff", "--binary", "--no-ext-diff", "--no-textconv", "--ignore-submodules=all", "--"],
        false,
      )
    ).stdout;
    const afterIndex = (await this.command(context, row, ["ls-files", "--stage", "-z"], false))
      .stdout;
    const afterHead =
      (
        await this.command(
          context,
          row,
          ["--no-replace-objects", "rev-parse", "--verify", "--quiet", "HEAD^{commit}"],
          false,
          [0, 1],
        )
      ).stdout.trim() || null;
    if (index !== afterIndex || head !== afterHead) fail("SUBMODULE_STALE_SELECTION");
    await this.admit(context);
    return {
      metadata,
      checkout: "present",
      currentOid: head,
      dirty: status.length > 0,
      stateKey: digest(JSON.stringify([head, index, working, status])),
      paths: files,
    };
  }
  private async checkout(context: SubmoduleContext, selection: SubmoduleSelection, target: string) {
    const before = await this.child(context, selection.observation);
    if (
      before.stateKey !== selection.child.stateKey ||
      before.metadata?.gitDir !== selection.child.metadata?.gitDir ||
      before.metadata?.cwd !== selection.child.metadata?.cwd
    )
      fail("SUBMODULE_STALE_SELECTION");
    await this.ports.finalAuthority(context, [selection], true);
    await this.command(
      context,
      selection.observation,
      [
        "-c",
        "submodule.recurse=false",
        "checkout",
        "--detach",
        "--no-recurse-submodules",
        target,
        "--",
      ],
      true,
    );
  }
}
