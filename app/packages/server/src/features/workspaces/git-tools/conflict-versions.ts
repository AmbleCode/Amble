import { createHmac, randomBytes } from "node:crypto";
import {
  getExplorerFileVersion,
  importExplorerFile,
  deleteRegularExplorerFile,
  assertRegularExplorerHistoricalAccess,
} from "../../../server/file-explorer/service.js";
import type { GitConflictVersions, GitToolsOperation } from "@getpaseo/protocol/git-tools";
export interface ConflictContext {
  workspaceId: string;
  cwd: string;
  stateToken: string;
  operation: GitConflictVersions["operation"];
}
export interface ConflictPorts {
  authorize(context: ConflictContext, path: string, write: boolean): Promise<void>;
  git(context: ConflictContext, args: string[], maxBytes: number): Promise<string>;
  maxBytes: number;
}
interface Version {
  versionId: string;
  side: "base" | "ours" | "theirs";
  stage: "1" | "2" | "3";
  kind: "absent" | "text" | "binary" | "unavailable";
  text?: string;
  mode?: string;
  reasonCode?: string;
}
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
export class ConflictVersions {
  private readonly key = randomBytes(32);
  constructor(private readonly ports: ConflictPorts) {}
  private sign(value: unknown) {
    return createHmac("sha256", this.key).update(JSON.stringify(value)).digest("hex");
  }
  async read(context: ConflictContext, path: string): Promise<GitConflictVersions> {
    await this.ports.authorize(context, path, false);
    await assertRegularExplorerHistoricalAccess({ root: context.cwd, relativePath: path });
    const raw = await this.ports.git(context, ["ls-files", "--unmerged", "-z", "--", path], 65536);
    if (!raw) fail("NO_CONFLICT");
    const rows = raw
      .split("\0")
      .filter(Boolean)
      .map((row) => {
        const match = /^(\d{6}) ([a-f0-9]{40,64}) ([123])\t(.+)$/.exec(row);
        if (!match || match[4] !== path) fail("INVALID_READ_RESULT");
        return { mode: match[1]!, oid: match[2]!, stage: match[3]! };
      });
    const conflictToken = this.sign([
      context.workspaceId,
      context.cwd,
      context.stateToken,
      context.operation,
      path,
      raw,
    ]);
    const versions: Version[] = [];
    for (const [index, side] of (["base", "ours", "theirs"] as const).entries()) {
      const stage = String(index + 1) as "1" | "2" | "3";
      const row = rows.find((value) => value.stage === stage);
      const versionId = this.sign([conflictToken, stage, row?.oid ?? "absent"]);
      if (!row) {
        versions.push({ versionId, side, stage, kind: "absent" });
        continue;
      }
      if (!["100644", "100755"].includes(row.mode)) {
        versions.push({
          versionId,
          side,
          stage,
          mode: row.mode,
          kind: "unavailable",
          reasonCode: "NON_REGULAR_VERSION",
        });
        continue;
      }
      const size = Number(
        (await this.ports.git(context, ["cat-file", "-s", row.oid], 4096)).trim(),
      );
      if (!Number.isSafeInteger(size) || size < 0) fail("INVALID_READ_RESULT");
      if (size > this.ports.maxBytes) {
        versions.push({
          versionId,
          side,
          stage,
          mode: row.mode,
          kind: "unavailable",
          reasonCode: "OUTPUT_LIMIT",
        });
        continue;
      }
      await this.ports.authorize(context, path, false);
      const text = await this.ports.git(
        context,
        ["cat-file", "blob", row.oid],
        this.ports.maxBytes,
      );
      versions.push(
        text.includes("\0") || text.includes("\ufffd")
          ? { versionId, side, stage, mode: row.mode, kind: "binary" }
          : { versionId, side, stage, mode: row.mode, kind: "text", text },
      );
    }
    const version = await getExplorerFileVersion({ root: context.cwd, relativePath: path });
    if (version.status === "error") fail("PATH_DENIED");
    await this.ports.authorize(context, path, false);
    if (
      raw !== (await this.ports.git(context, ["ls-files", "--unmerged", "-z", "--", path], 65536))
    )
      fail("STALE_CONFLICT");
    const result: GitConflictVersions = {
      workspaceId: context.workspaceId,
      path,
      conflictToken,
      fileRevision: version.status === "ready" ? version.revision : null,
      operation: context.operation,
      labels:
        context.operation === "rebase"
          ? { base: "Common base", ours: "Current rewritten base", theirs: "Commit being replayed" }
          : { base: "Common base", ours: "Current branch", theirs: "Incoming change" },
      versions,
    };
    if (Buffer.byteLength(JSON.stringify(result)) > this.ports.maxBytes) fail("OUTPUT_LIMIT");
    return result;
  }
  async use(
    context: ConflictContext,
    operation: Extract<GitToolsOperation, { kind: "conflictUseVersion" }>,
  ): Promise<void> {
    await this.ports.authorize(context, operation.path, true);
    const current = await this.read(context, operation.path);
    if (
      current.conflictToken !== operation.conflictToken ||
      current.fileRevision !== operation.expectedFileRevision
    )
      fail("STALE_CONFLICT");
    const selected = current.versions.find((version) => version.versionId === operation.versionId);
    if (!selected) fail("INVALID_VERSION");
    const expectedStages = await this.ports.git(
      context,
      ["ls-files", "--unmerged", "-z", "--", operation.path],
      65536,
    );
    const authorizeWrite = async () => {
      await this.ports.authorize(context, operation.path, true);
      await assertRegularExplorerHistoricalAccess({
        root: context.cwd,
        relativePath: operation.path,
      });
      if (
        expectedStages !==
        (await this.ports.git(
          context,
          ["ls-files", "--unmerged", "-z", "--", operation.path],
          65536,
        ))
      )
        fail("STALE_CONFLICT");
      return true;
    };
    if (selected.kind === "absent") {
      if (current.fileRevision === null) return;
      const result = await deleteRegularExplorerFile({
        root: context.cwd,
        relativePath: operation.path,
        expectedRevision: current.fileRevision,
        authorizeWrite,
      });
      if (result.status !== "deleted")
        fail(result.status === "conflict" ? "STALE_CONFLICT" : "PATH_DENIED");
    } else {
      if (selected.kind !== "text" || selected.text === undefined) fail("VERSION_UNAVAILABLE");
      // Existing import preserves an existing mode, but does not create executable files.
      if (selected.mode === "100755" && current.fileRevision === null)
        fail("VERSION_MODE_UNAVAILABLE");
      const result = await importExplorerFile({
        root: context.cwd,
        relativePath: operation.path,
        contentBase64: Buffer.from(selected.text).toString("base64"),
        expectedRevision: current.fileRevision,
        authorizeWrite,
      });
      if (result.status !== "imported")
        fail(
          result.status === "conflict" || result.status === "exists"
            ? "STALE_CONFLICT"
            : "PATH_DENIED",
        );
    }
    await this.ports.authorize(context, operation.path, true);
  }
}
