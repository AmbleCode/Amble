import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import {
  assertRegularExplorerHistoricalAccess,
  createExplorerEntry,
  deleteRegularExplorerFile,
  getExplorerFileVersion,
  importExplorerFile,
  readExplorerFileBytes,
} from "../../../server/file-explorer/service.js";
import { createRunGitCommand } from "../../../utils/run-git-command.js";
import type { CheckpointFilesystem, CheckpointGitState, CheckpointScope } from "./types.js";
import {
  CHECKPOINT_CODES,
  CHECKPOINT_LIMITS,
  CloudCheckpointError,
  checkpointPath,
  fail,
  hash,
} from "./validation.js";

export interface ProjectCheckpointFilesystemOptions {
  /** Registry/authority owner resolves the current approved project workspace, never a request root. */
  resolveRoot(scope: CheckpointScope): Promise<string>;
  readGit?(scope: CheckpointScope, root: string): Promise<CheckpointGitState>;
}

export function createProjectCheckpointFilesystem(
  options: ProjectCheckpointFilesystemOptions,
): CheckpointFilesystem {
  const git = createRunGitCommand("cloud-workspace-checkpoint");
  const rootFor = async (scope: CheckpointScope) => realpath(await options.resolveRoot(scope));
  return {
    identity: rootFor,
    async read(scope, relativePath) {
      checkpointPath(relativePath);
      const root = await rootFor(scope);
      try {
        // The existing gateway checks every ancestor, links and hardlink count, including missing paths.
        await assertRegularExplorerHistoricalAccess({ root, relativePath });
        const version = await getExplorerFileVersion({ root, relativePath });
        if (version.status === "missing") return null;
        if (version.status !== "ready") fail(CHECKPOINT_CODES.BLOCKED);
        const file = await readExplorerFileBytes({
          root,
          relativePath,
          maxBytes: CHECKPOINT_LIMITS.fileBytes,
        });
        await assertRegularExplorerHistoricalAccess({ root, relativePath });
        const after = await getExplorerFileVersion({ root, relativePath });
        if (
          after.status !== "ready" ||
          after.revision !== file.revision ||
          version.revision !== file.revision
        )
          fail(CHECKPOINT_CODES.CONFLICT);
        return { content: file.bytes, revision: file.revision };
      } catch (error) {
        if (error instanceof CloudCheckpointError) throw error;
        fail(CHECKPOINT_CODES.BLOCKED);
      }
    },
    async git(scope) {
      const root = await rootFor(scope);
      if (options.readGit) return options.readGit(scope, root);
      const command = async (args: string[], accepts: number[] = [0]) => {
        const result = await git(
          ["-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", ...args],
          {
            cwd: root,
            timeout: 5000,
            maxOutputBytes: 256 * 1024,
            acceptExitCodes: accepts,
            envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
          },
        );
        if (result.truncated || result.exitCode === null || !accepts.includes(result.exitCode))
          fail(CHECKPOINT_CODES.UNAVAILABLE);
        return result;
      };
      try {
        const repository = await command(["rev-parse", "--is-inside-work-tree"], [0, 128]);
        if (repository.exitCode !== 0 || repository.stdout.trim() !== "true")
          return { head: null, branch: null, dirty: false, statusHash: hash("non-git") };
        const head = await command(["rev-parse", "--verify", "HEAD"], [0, 128]);
        const branch = await command(["symbolic-ref", "--quiet", "--short", "HEAD"], [0, 1]);
        const status = await command([
          "status",
          "--porcelain=v1",
          "--untracked-files=all",
          "--ignore-submodules=all",
          "-z",
          "--",
          ".",
        ]);
        return {
          head: head.exitCode === 0 ? head.stdout.trim() : null,
          branch: branch.exitCode === 0 ? branch.stdout.trim() : null,
          dirty: status.stdout.length > 0,
          statusHash: hash(status.stdout),
        };
      } catch {
        fail(CHECKPOINT_CODES.UNAVAILABLE);
      }
    },
    async apply(input) {
      const relativePath = checkpointPath(input.path);
      const suppliedCurrent = input.authorize.current;
      if (typeof suppliedCurrent !== "function") fail(CHECKPOINT_CODES.UNAVAILABLE);
      const current = () => {
        try {
          return suppliedCurrent() === true;
        } catch {
          return false;
        }
      };
      if (!current()) return "denied";
      const root = await rootFor(input.scope);
      if (!current()) return "denied";
      const authorizeWrite = Object.assign(
        async () => {
          try {
            if (
              !current() ||
              !(await input.authorize()) ||
              !current() ||
              (await rootFor(input.scope)) !== root
            )
              return false;
            await assertRegularExplorerHistoricalAccess({ root, relativePath });
            return current();
          } catch {
            return false;
          }
        },
        { current },
      );
      if (!(await authorizeWrite())) return "denied";
      if (input.content === null) {
        if (input.expectedRevision === null) {
          const version = await getExplorerFileVersion({ root, relativePath });
          if (!current()) return "denied";
          return version.status === "missing" ? "applied" : "conflict";
        }
        // Forward the same strict current proof to the allocated final-unlink guard.
        const result = await deleteRegularExplorerFile({
          root,
          relativePath,
          expectedRevision: input.expectedRevision,
          authorizeWrite,
        });
        return deletedCheckpointResult(result.status);
      }
      // Create only the reviewed file's missing parent chain through the same gateway.
      const parents = relativePath.split("/").slice(0, -1);
      for (let index = 0; index < parents.length; index++) {
        if (!(await authorizeWrite())) return "denied";
        let stat;
        try {
          stat = await lstat(path.join(root, ...parents.slice(0, index + 1)));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") return "denied";
        }
        if (stat) {
          if (!stat.isDirectory() || stat.isSymbolicLink()) return "denied";
        } else {
          const result = await createExplorerEntry({
            root,
            parentPath: parents.slice(0, index).join("/") || ".",
            name: parents[index]!,
            kind: "directory",
            authorizeWrite,
          });
          if (result.status !== "ok") return "denied";
        }
        if (!(await authorizeWrite())) return "denied";
      }
      const result = await importExplorerFile({
        root,
        relativePath,
        expectedRevision: input.expectedRevision,
        contentBase64: Buffer.from(input.content).toString("base64"),
        authorizeWrite,
      });
      return importedCheckpointResult(result.status);
    },
  };
}

function deletedCheckpointResult(status: string): "applied" | "conflict" | "denied" {
  if (status === "deleted") return "applied";
  if (status === "conflict") return "conflict";
  return "denied";
}

function importedCheckpointResult(status: string): "applied" | "conflict" | "denied" {
  if (status === "imported") return "applied";
  if (status === "conflict" || status === "exists") return "conflict";
  return "denied";
}
