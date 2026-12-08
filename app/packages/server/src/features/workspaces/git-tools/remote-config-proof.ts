import { createHash } from "node:crypto";
import type { BigIntStats } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";

interface Context {
  cwd: string;
  common: string;
  gitDir: string;
}
interface Ports {
  admit(): Promise<void>;
  git(args: string[], maximum: number, codes?: number[]): Promise<string>;
  environmentIdentity(): string;
}
interface Location {
  file: string;
  scope: "system" | "global" | "local" | "worktree";
}
interface FileProof extends Location {
  exists: boolean;
  revision: string;
}
export interface RemoteConfigProof {
  readonly signature: string;
  readonly keys: readonly string[];
  /** Names whose retained configuration leaves at least one URL after empty resets. */
  readonly configuredUrlRemotes: readonly string[];
  readonly environment: string;
  readonly files: readonly FileProof[];
}
const maximum = 1024 * 1024;
// The shared Git runner contributes the first two rows; the service adds three.
// Multiplicity and ordering are intentional, including the repeated fsmonitor.
const commandEntries = [
  ["core.quotepath", "false"],
  ["core.fsmonitor", "false"],
  // resolveGitDiscovery keeps Git from adopting a directory that only looks bare.
  ["safe.barerepository", "explicit"],
  ["core.fsmonitor", "false"],
  ["core.editor", "true"],
  ["sequence.editor", "true"],
] as const;
const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
function fail(reason: string): never {
  throw new Error(`GIT_TOOLS_REMOTE_PUBLICATION_${reason}`);
}
function revision(stats: BigIntStats) {
  return [
    stats.dev,
    stats.ino,
    stats.mode,
    stats.nlink,
    stats.size,
    stats.mtimeNs,
    stats.ctimeNs,
  ].join(":");
}
function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
function configPaths(value: string, count: number) {
  if (!value) return [];
  if (!value.endsWith("\n") || Buffer.byteLength(value) > 32768) fail("CONFIG_UNAVAILABLE");
  const rows = value.replace(/\r?\n$/, "").split(/\r?\n/);
  if (
    rows.length > count ||
    rows.some((row) => !row || /[\p{Cc}\p{Cs}]/u.test(row) || !path.isAbsolute(row))
  )
    fail("CONFIG_UNAVAILABLE");
  return rows.map((row) => path.resolve(row));
}
function environment(ports: Pick<Ports, "environmentIdentity">) {
  const identity = ports.environmentIdentity();
  if (!/^[a-f0-9]{64}$/.test(identity)) fail("CONFIG_UNAVAILABLE");
  return identity;
}

/** Physical config observations stay private and use the existing bounded file gateway. */
async function observeFile(location: Location, ports: Pick<Ports, "admit">): Promise<FileProof> {
  await ports.admit();
  const parsed = path.parse(location.file);
  const segments = location.file.slice(parsed.root.length).split(path.sep);
  let current = parsed.root;
  const ancestors: string[] = [];
  for (let index = 0; index < segments.length; index++) {
    current = path.join(current, segments[index]!);
    let stats: BigIntStats;
    try {
      stats = await lstat(current, { bigint: true });
    } catch (error) {
      if (!missing(error)) throw error;
      await ports.admit();
      return {
        ...location,
        exists: false,
        revision: JSON.stringify([ancestors, "absent", current]),
      };
    }
    if (stats.isSymbolicLink() || path.relative(current, await realpath(current)) !== "")
      fail("CONFIG_UNAVAILABLE");
    if (index < segments.length - 1) {
      if (!stats.isDirectory()) fail("CONFIG_UNAVAILABLE");
      // Directory contents may change independently; only placement identity is retained.
      ancestors.push([current, stats.dev, stats.ino, stats.mode].join(":"));
      continue;
    }
    if (!stats.isFile() || stats.nlink !== 1n || stats.size > BigInt(maximum))
      fail("CONFIG_UNAVAILABLE");
    const bytes = await readBoundedExplorerFile(
      { root: path.dirname(current), relativePath: path.basename(current) },
      maximum,
    );
    if (
      revision(await lstat(current, { bigint: true })) !== revision(stats) ||
      path.relative(current, await realpath(current)) !== ""
    )
      fail("STALE");
    await ports.admit();
    return {
      ...location,
      exists: true,
      revision: JSON.stringify([ancestors, revision(stats), digest(bytes)]),
    };
  }
  fail("CONFIG_UNAVAILABLE");
}

function configEntry(fields: string[], index: number) {
  const [scope, origin, item] = fields.slice(index, index + 3);
  if (scope === undefined || origin === undefined || item === undefined) fail("CONFIG_UNAVAILABLE");
  const separator = item.indexOf("\n");
  const key = separator < 0 ? item : item.slice(0, separator);
  const value = separator < 0 ? null : item.slice(separator + 1);
  if (!key || /[\p{Cc}\p{Cs}]/u.test(key)) fail("CONFIG_UNAVAILABLE");
  if (/^include(?:if\..*)?\.path$/i.test(key)) fail("CONFIG_UNAVAILABLE");
  return { scope, origin, key, value };
}

function validateOrigins(raw: string, context: Context, files: readonly FileProof[]) {
  if (!raw.endsWith("\0") || Buffer.byteLength(raw) > maximum) fail("CONFIG_UNAVAILABLE");
  const fields = raw.slice(0, -1).split("\0");
  if (fields.length % 3 || fields.length > 60000) fail("CONFIG_UNAVAILABLE");
  let commands = 0;
  const keys: string[] = [];
  const configuredUrlRemotes = new Set<string>();
  for (let index = 0; index < fields.length; index += 3) {
    const { scope, origin, key, value } = configEntry(fields, index);
    if (scope === "command") {
      const expected = commandEntries[commands];
      if (origin !== "command line:" || !expected || expected[0] !== key || expected[1] !== value)
        fail("CONFIG_UNAVAILABLE");
      commands++;
    } else {
      if (commands !== 0) fail("CONFIG_UNAVAILABLE");
      if (!origin.startsWith("file:") || /[\p{Cc}\p{Cs}]/u.test(origin)) fail("CONFIG_UNAVAILABLE");
      const file = path.resolve(context.cwd, origin.slice(5));
      if (
        !files.some(
          (proof) =>
            proof.scope === scope && proof.exists && path.relative(proof.file, file) === "",
        )
      )
        fail("CONFIG_UNAVAILABLE");
      const remoteUrl = /^remote\.(.+)\.url$/.exec(key);
      if (remoteUrl) {
        if (value === null) fail("CONFIG_UNAVAILABLE");
        // Git add_url clears all prior URLs for an explicit empty value.
        if (value.length === 0) configuredUrlRemotes.delete(remoteUrl[1]!);
        else configuredUrlRemotes.add(remoteUrl[1]!);
      }
    }
    keys.push(key);
  }
  if (commands !== commandEntries.length) fail("CONFIG_UNAVAILABLE");
  return { keys, configuredUrlRemotes: [...configuredUrlRemotes] };
}

/** Records absent default roots too; unsupported includes/origins never reach network dispatch. */
export async function captureRemoteConfig(
  context: Context,
  ports: Ports,
): Promise<RemoteConfigProof> {
  await ports.admit();
  const env = environment(ports);
  const system = configPaths(await ports.git(["var", "GIT_CONFIG_SYSTEM"], 32768, [0, 1]), 1);
  const global = configPaths(await ports.git(["var", "GIT_CONFIG_GLOBAL"], 32768, [0, 1]), 2);
  const locations: Location[] = [
    ...system.map((file) => ({ file, scope: "system" as const })),
    ...global.map((file) => ({ file, scope: "global" as const })),
    { file: path.join(context.common, "config"), scope: "local" },
    { file: path.join(context.gitDir, "config.worktree"), scope: "worktree" },
  ];
  if (
    locations.some((item, i) =>
      locations.slice(0, i).some((other) => path.relative(item.file, other.file) === ""),
    )
  )
    fail("CONFIG_UNAVAILABLE");
  const files: FileProof[] = [];
  for (const location of locations) files.push(await observeFile(location, ports));
  const raw = await ports.git(
    ["config", "--no-includes", "--null", "--show-scope", "--show-origin", "--list"],
    maximum,
  );
  const origins = validateOrigins(raw, context, files);
  const proof = {
    signature: digest(JSON.stringify([env, raw, files])),
    ...origins,
    environment: env,
    files,
  };
  await confirmRemoteConfig(proof, ports);
  return proof;
}

/** No Git/process callback: safe after the service's final Git observation phase. */
export async function confirmRemoteConfig(proof: RemoteConfigProof, ports: Omit<Ports, "git">) {
  await ports.admit();
  if (environment(ports) !== proof.environment) fail("STALE");
  for (const file of proof.files) {
    const observed = await observeFile(file, ports);
    if (observed.exists !== file.exists || observed.revision !== file.revision) fail("STALE");
  }
  await ports.admit();
  if (environment(ports) !== proof.environment) fail("STALE");
}
