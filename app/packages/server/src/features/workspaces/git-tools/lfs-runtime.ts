import path from "node:path";
import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import type { BigIntStats } from "node:fs";
import { GitToolsLfsDetailsSchema, GitToolsPathSchema } from "@getpaseo/protocol/git-tools";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import type { RepositoryReadContext } from "./repository-reads.js";
import { parseLfsFilterAttributes } from "./lfs-attributes.js";
import { classifyLfsContent, parseLfsPointer } from "./lfs-pointer.js";
import { observeLfsWorking, LFS_REQUEST_HASH_LIMIT } from "./lfs-working.js";

export interface LfsContext extends RepositoryReadContext {
  common: string;
  gitDir: string;
  head: string | null;
}
export interface LfsRuntimePorts {
  signal: AbortSignal;
  authorize(context: LfsContext): Promise<void>;
  path(context: LfsContext, relative: string): Promise<void>;
  /** Exact private structured source, never a general regular-file permission. */
  attributes(context: LfsContext, relative: string | null): Promise<void>;
  /** Fixed local no-replace/no-lazy args and no-system/global attribute environment. */
  git(context: LfsContext, args: string[], maxBytes: number): Promise<Uint8Array>;
  finalAuthority(
    context: LfsContext,
    paths: readonly string[],
    attributes: readonly string[],
  ): Promise<void>;
}
interface IndexEntry {
  mode: string;
  oid: string;
  stage: number;
}
interface AttributeFile {
  relative: string | null;
  identity: string;
  bytes: number;
}
const objectId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const digest = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_LFS_${code}`);
}
function text(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    fail("INVALID_OBSERVATION");
  }
}
function attributePaths(paths: readonly string[]) {
  const all = new Set([".gitattributes"]);
  for (const relative of paths) {
    const parts = relative.split("/");
    for (let count = 1; count < parts.length; count++)
      all.add(parts.slice(0, count).join("/") + "/.gitattributes");
  }
  if (all.size > 1000) fail("OUTPUT_LIMIT");
  return [...all].sort();
}
function indexEntries(bytes: Uint8Array, requested: Set<string>) {
  const raw = text(bytes),
    found = new Map<string, IndexEntry[]>();
  if (raw && !raw.endsWith("\0")) fail("INVALID_OBSERVATION");
  const rows = raw ? raw.slice(0, -1).split("\0") : [];
  if (rows.length > requested.size * 3) fail("OUTPUT_LIMIT");
  for (const row of rows) {
    const tab = row.indexOf("\t"),
      fields = row.slice(0, tab).split(" "),
      relative = row.slice(tab + 1);
    if (
      tab < 0 ||
      fields.length !== 3 ||
      !requested.has(relative) ||
      !["100644", "100755", "120000", "160000"].includes(fields[0]!) ||
      !objectId.test(fields[1]!) ||
      !/^[0-3]$/.test(fields[2]!)
    )
      fail("INVALID_OBSERVATION");
    const entry = { mode: fields[0]!, oid: fields[1]!, stage: Number(fields[2]) };
    const existing = found.get(relative) ?? [];
    if (
      existing.some((item) => item.stage === entry.stage || item.stage === 0 || entry.stage === 0)
    )
      fail("INVALID_OBSERVATION");
    found.set(relative, [...existing, entry]);
  }
  return found;
}

/** No process or file is reached without the current owning service's admitted context. */
export class LfsRuntime {
  constructor(private readonly ports: LfsRuntimePorts) {}
  private async admit(context: LfsContext) {
    if (this.ports.signal.aborted) fail("DENIED");
    await this.ports.authorize(context);
    if (this.ports.signal.aborted) fail("DENIED");
  }
  private async git(context: LfsContext, args: string[], maxBytes = 1048576) {
    await this.admit(context);
    const bytes = await this.ports.git(
      context,
      ["--no-lazy-fetch", "--no-replace-objects", "-c", "core.attributesFile=", ...args],
      maxBytes,
    );
    if (bytes.byteLength > maxBytes) fail("OUTPUT_LIMIT");
    await this.admit(context);
    return bytes;
  }
  private async attributeFile(
    context: LfsContext,
    relative: string | null,
    maximum: number,
  ): Promise<AttributeFile> {
    await this.ports.attributes(context, relative);
    const root = relative === null ? context.common : context.cwd;
    const name = relative ?? "info/attributes";
    const file = path.join(root, name);
    let before: BigIntStats;
    try {
      before = await lstat(file, { bigint: true });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        await this.ports.attributes(context, relative);
        return { relative, identity: "absent", bytes: 0 };
      }
      fail("ATTRIBUTES_DENIED");
    }
    if (
      !before.isFile() ||
      before.isSymbolicLink() ||
      before.nlink !== 1n ||
      before.size > BigInt(maximum) ||
      (await realpath(file)) !== file
    )
      fail("ATTRIBUTES_DENIED");
    const bytes = await readBoundedExplorerFile({ root, relativePath: name }, Math.max(1, maximum));
    const after = await lstat(file, { bigint: true });
    const identity = (stat: typeof before) =>
      [stat.dev, stat.ino, stat.mode, stat.nlink, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
    if (identity(before) !== identity(after)) fail("SOURCE_CHANGED");
    await this.ports.attributes(context, relative);
    return { relative, identity: identity(after) + ":" + digest(bytes), bytes: bytes.byteLength };
  }
  private async facts(
    context: LfsContext,
    paths: readonly string[],
    attributes: readonly string[],
  ) {
    const requested = new Set([...paths, ...attributes]);
    const raw = await this.git(context, ["ls-files", "--stage", "-z", "--", ...requested]);
    const index = indexEntries(raw, requested);
    const files: AttributeFile[] = [];
    let remaining = 1048576;
    for (const relative of [...attributes, null]) {
      const file = await this.attributeFile(context, relative, remaining);
      files.push(file);
      remaining -= file.bytes;
      if (relative === null) continue;
      const rows = index.get(relative) ?? [];
      if (
        rows.length &&
        (rows.length !== 1 || rows[0]!.stage !== 0 || !["100644", "100755"].includes(rows[0]!.mode))
      )
        fail("ATTRIBUTES_DENIED");
      if (rows.length) {
        const blob = await this.blob(context, rows[0]!.oid, true, remaining);
        remaining -= Number(blob.byteLength);
      }
    }
    return { index, identity: digest(JSON.stringify([digest(raw), files])) };
  }
  private async blob(context: LfsContext, oid: string, attribute = false, maximum = 1048576) {
    const info = text(await this.git(context, ["cat-file", "-s", oid], 128)).trim();
    if (!/^(?:0|[1-9][0-9]{0,18})$/.test(info) || BigInt(info) > 9223372036854775807n)
      fail("INVALID_OBSERVATION");
    const type = text(await this.git(context, ["cat-file", "-t", oid], 32)).trim();
    if (type !== "blob") fail("INVALID_OBSERVATION");
    if (!attribute && BigInt(info) >= 1024n)
      return {
        byteLength: info,
        pointer: { kind: "unverified-pointer" as const, reason: "oversized" as const },
      };
    if (BigInt(info) > BigInt(maximum)) fail("OUTPUT_LIMIT");
    const bytes = await this.git(context, ["cat-file", "blob", oid], Number(info) + 1);
    if (bytes.byteLength !== Number(info)) fail("SOURCE_CHANGED");
    const actual = createHash(oid.length === 40 ? "sha1" : "sha256")
      .update(`blob ${info}\0`)
      .update(bytes)
      .digest("hex");
    if (actual !== oid) fail("SOURCE_CHANGED");
    return { byteLength: info, pointer: parseLfsPointer(bytes) };
  }
  private async indexFact(context: LfsContext, entries: readonly IndexEntry[]) {
    if (!entries.length) return { kind: "absent" as const };
    if (entries.length !== 1 || entries[0]!.stage !== 0) return { kind: "conflicted" as const };
    const entry = entries[0]!;
    if (entry.mode === "120000" || entry.mode === "160000")
      return { kind: "non-regular" as const, oid: entry.oid, mode: entry.mode };
    if (entry.mode !== "100644" && entry.mode !== "100755") fail("INVALID_OBSERVATION");
    return {
      kind: "blob" as const,
      oid: entry.oid,
      mode: entry.mode,
      ...(await this.blob(context, entry.oid)),
    };
  }
  private working(context: LfsContext, relative: string, remainingHashBytes: number) {
    return observeLfsWorking({
      root: context.cwd,
      relativePath: relative,
      signal: this.ports.signal,
      remainingHashBytes,
      admit: async () => {
        await this.admit(context);
        await this.ports.path(context, relative);
      },
    });
  }
  async read(context: LfsContext, paths: readonly string[]) {
    if (
      !paths.length ||
      paths.length > 100 ||
      new Set(paths).size !== paths.length ||
      paths.some((relative) => !GitToolsPathSchema.safeParse(relative).success)
    )
      fail("INVALID_REQUEST");
    await this.admit(context);
    for (const relative of paths) await this.ports.path(context, relative);
    const attributes = attributePaths(paths);
    const before = await this.facts(context, paths, attributes);
    const workingAttrs = parseLfsFilterAttributes(
      await this.git(context, ["check-attr", "-z", "filter", "--", ...paths]),
      paths,
      true,
    );
    const indexAttrs = parseLfsFilterAttributes(
      await this.git(context, ["check-attr", "--cached", "-z", "filter", "--", ...paths]),
      paths,
      true,
    );
    const rows = [],
      workingIdentities = new Map<string, string>();
    let remaining = LFS_REQUEST_HASH_LIMIT;
    for (let position = 0; position < paths.length; position++) {
      const relative = paths[position]!;
      const index = await this.indexFact(context, before.index.get(relative) ?? []);
      const working = await this.working(context, relative, remaining);
      remaining -= working.hashedBytes;
      workingIdentities.set(relative, working.identity);
      const indexAttribute = indexAttrs[position]!,
        workingAttribute = workingAttrs[position]!;
      const recorded = index.kind === "blob" ? index.pointer : { kind: "not-pointer" as const };
      const content =
        working.fact.kind === "non-regular"
          ? "unverified"
          : classifyLfsContent(
              indexAttribute.attribute,
              recorded,
              working.fact.kind === "file" ? working.fact : null,
            );
      rows.push({
        path: relative,
        index,
        working: working.fact,
        content,
        attributes: {
          working: { attribute: workingAttribute.attribute, reported: workingAttribute.reported },
          index: { attribute: indexAttribute.attribute, reported: indexAttribute.reported },
        },
      });
    }
    const result = GitToolsLfsDetailsSchema.parse({
      workspaceId: context.workspaceId,
      rows,
      attributeScope: "repository-local",
      network: "not-contacted",
      tool: { status: "unprobed", version: null },
    });
    if (Buffer.byteLength(JSON.stringify(result)) > 1048576) fail("OUTPUT_LIMIT");
    const confirmDelivery = async () => {
      if ((await this.facts(context, paths, attributes)).identity !== before.identity)
        fail("SOURCE_CHANGED");
      for (const relative of paths) {
        // Zero allowance rechecks identity without rehashing content; empty files remain complete.
        if ((await this.working(context, relative, 0)).identity !== workingIdentities.get(relative))
          fail("SOURCE_CHANGED");
      }
      await this.ports.finalAuthority(context, paths, attributes);
    };
    await confirmDelivery();
    return { result, confirmDelivery };
  }
}
