import path from "node:path";
import { devNull } from "node:os";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import type { BigIntStats } from "node:fs";
import { lstatSync, realpathSync, openSync, fstatSync, readSync, closeSync } from "node:fs";
import {
  GitToolsOperationSchema,
  GitToolsRepositorySettingsSchema,
  type GitToolsOperation,
  type GitToolsRepositorySettings,
} from "@getpaseo/protocol/git-tools";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import {
  parseRepositorySettingsValues,
  REPOSITORY_SETTINGS_KEY_PATTERN,
  type RepositorySettingsNumericBooleans,
  type RepositorySettingsValues,
} from "./repository-settings-values.js";

export interface RepositorySettingsContext {
  workspaceId: string;
  cwd: string;
  common: string;
  gitDir: string;
  head: string | null;
  sourceGeneration: string;
  lifecycleToken?: string;
}
export interface RepositorySettingsPorts {
  signal: AbortSignal;
  /** Current registration/canonical metadata/source/HEAD, under the common repository lease. */
  authorize(context: RepositorySettingsContext, write: boolean): Promise<void>;
  /** Fixed commands only, complete bounded success; no ambient Git config overlays. */
  git(
    context: RepositorySettingsContext,
    args: string[],
    maxBytes: number,
    allowedExitCodes?: number[],
    beforeSpawn?: () => void,
  ): Promise<Uint8Array>;
  /** Existing registered-source owner supplies a synchronous permission/lifecycle fence. */
  admitLaunch(context: RepositorySettingsContext): Promise<() => void>;
  /** Recheck outer state/HEAD and acquire preservation facts immediately before mutation. */
  beforeWrite(context: RepositorySettingsContext): Promise<void>;
  /** Verify original HEAD/index/ordinary working bytes and live authority after mutation. */
  afterWrite(context: RepositorySettingsContext): Promise<void>;
}
type SettingOperation = Extract<GitToolsOperation, { kind: "repositorySettingSet" }>;
interface ConfigFile {
  root: string;
  name: string;
  identity: string;
  exists: boolean;
}
interface Facts {
  local: ConfigFile;
  worktree: ConfigFile | null;
  localValues: RepositorySettingsValues;
  worktreeValues: RepositorySettingsValues | null;
  status: GitToolsRepositorySettings["worktreeStatus"];
  localIncludes: boolean;
  worktreeIncludes: boolean | null;
  version: string;
}
interface Selection {
  context: string;
  facts: string;
  expiresAt: number;
  local: ConfigFile;
  worktree: ConfigFile | null;
}
const digest = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");
const maxConfigBytes = 1048576;
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_SETTINGS_${code}`);
}
function text(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    fail("INVALID_OBSERVATION");
  }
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
function binding(context: RepositorySettingsContext) {
  return JSON.stringify([
    context.workspaceId,
    context.cwd,
    context.common,
    context.gitDir,
    context.head,
    context.sourceGeneration,
    context.lifecycleToken ?? null,
  ]);
}
function numericProfile(version: string): RepositorySettingsNumericBooleans {
  const match = /^git version (\d+)\.(\d+)\.(\d+)(?:[^\r\n]*)\r?\n?$/.exec(version);
  if (!match) fail("GIT_VERSION_UNAVAILABLE");
  return Number(match[1]) > 2 || (Number(match[1]) === 2 && Number(match[2]) >= 50)
    ? "git-2.50-and-later"
    : "git-before-2.50";
}

/** Private fixed config owner. Caller retains the common lease and final service delivery fence. */
export class RepositorySettings {
  private readonly secret = randomBytes(32);
  private readonly selections = new Map<string, Selection>();
  private retired = false;
  constructor(private readonly ports: RepositorySettingsPorts) {}
  dispose() {
    this.retired = true;
    this.selections.clear();
  }
  private async admit(context: RepositorySettingsContext, write = false) {
    if (this.retired || this.ports.signal.aborted) fail("DENIED");
    await this.ports.authorize(context, write);
    if (this.retired || this.ports.signal.aborted) fail("DENIED");
  }
  private async git(
    context: RepositorySettingsContext,
    args: string[],
    maxBytes = 65536,
    allowedExitCodes = [0],
  ) {
    await this.admit(context);
    const bytes = await this.ports.git(context, args, maxBytes, allowedExitCodes);
    if (bytes.byteLength > maxBytes) fail("OUTPUT_LIMIT");
    await this.admit(context);
    return bytes;
  }
  private async config(
    context: RepositorySettingsContext,
    root: string,
    name: string,
  ): Promise<ConfigFile> {
    await this.admit(context);
    if (!path.isAbsolute(root) || (await realpath(root)) !== root) fail("METADATA_DENIED");
    const rootStats = await lstat(root);
    if (!rootStats.isDirectory() || rootStats.isSymbolicLink()) fail("METADATA_DENIED");
    const file = path.join(root, name);
    let before: BigIntStats;
    try {
      before = await lstat(file, { bigint: true });
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
      await this.admit(context);
      return { root, name, identity: "absent", exists: false };
    }
    if (
      !before.isFile() ||
      before.isSymbolicLink() ||
      before.nlink !== 1n ||
      before.size > BigInt(maxConfigBytes) ||
      (await realpath(file)) !== file
    )
      fail("METADATA_DENIED");
    const bytes = await readBoundedExplorerFile({ root, relativePath: name }, maxConfigBytes);
    if (
      revision(await lstat(file, { bigint: true })) !== revision(before) ||
      (await realpath(root)) !== root ||
      (await realpath(file)) !== file
    )
      fail("SOURCE_CHANGED");
    await this.admit(context);
    return { root, name, exists: true, identity: `${revision(before)}:${digest(bytes)}` };
  }
  private async readConfig(context: RepositorySettingsContext, file: ConfigFile, args: string[]) {
    if (!file.exists) return new Uint8Array();
    return this.git(
      context,
      ["config", "--no-includes", "--file", path.join(file.root, file.name), "--null", ...args],
      65536,
      [0, 1],
    );
  }
  private assertConfig(file: ConfigFile) {
    const target = path.join(file.root, file.name);
    if (realpathSync(file.root) !== file.root) fail("METADATA_DENIED");
    let stats: BigIntStats;
    try {
      stats = lstatSync(target, { bigint: true });
    } catch (error) {
      if (!file.exists && error instanceof Error && "code" in error && error.code === "ENOENT")
        return;
      fail("STALE");
    }
    if (
      !file.exists ||
      !stats.isFile() ||
      stats.isSymbolicLink() ||
      stats.nlink !== 1n ||
      stats.size > BigInt(maxConfigBytes) ||
      realpathSync(target) !== target
    )
      fail("METADATA_DENIED");
    const descriptor = openSync(target, "r");
    try {
      const buffer = Buffer.alloc(maxConfigBytes + 1);
      let length = 0,
        count = 0;
      do {
        count = readSync(descriptor, buffer, length, buffer.length - length, length);
        length += count;
      } while (count && length < buffer.length);
      if (
        length > maxConfigBytes ||
        revision(fstatSync(descriptor, { bigint: true })) !== revision(stats) ||
        revision(lstatSync(target, { bigint: true })) !== revision(stats) ||
        `${revision(stats)}:${digest(buffer.subarray(0, length))}` !== file.identity
      )
        fail("STALE");
    } finally {
      closeSync(descriptor);
    }
  }
  private async values(
    context: RepositorySettingsContext,
    file: ConfigFile,
    profile: RepositorySettingsNumericBooleans,
    binaryNumerals: boolean,
  ) {
    return parseRepositorySettingsValues(
      await this.readConfig(context, file, ["--get-regexp", REPOSITORY_SETTINGS_KEY_PATTERN]),
      true,
      profile,
      binaryNumerals,
    );
  }
  private async includes(context: RepositorySettingsContext, file: ConfigFile) {
    // Only matching keys are observed. Include targets and all their values stay private/unread.
    const raw = text(
      await this.readConfig(context, file, [
        "--name-only",
        "--get-regexp",
        String.raw`^(include\.path|includeif\..*\.path)$`,
      ]),
    );
    if (raw && !raw.endsWith("\0")) fail("INVALID_OBSERVATION");
    return raw.length > 0;
  }
  private async worktreeStatus(
    context: RepositorySettingsContext,
    local: ConfigFile,
    profile: RepositorySettingsNumericBooleans,
    binaryNumerals: boolean,
  ): Promise<Facts["status"]> {
    const raw = text(
      await this.readConfig(context, local, [
        "--get-regexp",
        String.raw`^extensions\.worktreeconfig$`,
      ]),
    );
    if (!raw) return "disabled";
    if (!raw.endsWith("\0") || raw.slice(0, -1).includes("\0")) return "unavailable";
    const prefix = "extensions.worktreeconfig";
    if (!raw.startsWith(prefix) || !["\n", "\0"].includes(raw[prefix.length]!))
      fail("INVALID_OBSERVATION");
    const booleanFact = parseRepositorySettingsValues(
      Buffer.from(`core.autocrlf${raw.slice(prefix.length)}`),
      true,
      profile,
      binaryNumerals,
    ).autoCrlf;
    if (booleanFact.status === "value" && booleanFact.value === "true") return "enabled";
    if (booleanFact.status === "value" && booleanFact.value === "false") return "disabled";
    return "unavailable";
  }
  private async unchanged(context: RepositorySettingsContext, file: ConfigFile) {
    if ((await this.config(context, file.root, file.name)).identity !== file.identity)
      fail("SOURCE_CHANGED");
  }
  private async facts(context: RepositorySettingsContext): Promise<Facts> {
    const local = await this.config(context, context.common, "config");
    const version = text(await this.git(context, ["--version"], 256));
    const profile = numericProfile(version);
    // Base-0 binary syntax depends on Git's C library/build, not its version.
    // Probe a fixed command-line value against an empty file; never load includes.
    const binaryProbe = text(
      await this.git(
        context,
        [
          "config",
          "--no-includes",
          "--file",
          devNull,
          "--type=bool",
          "--default",
          "0b1",
          "--get",
          "lyre.probe",
        ],
        16,
        [0, 128],
      ),
    );
    if (binaryProbe !== "" && binaryProbe !== "true\n") fail("INVALID_OBSERVATION");
    const binaryNumerals = binaryProbe === "true\n";
    const status = await this.worktreeStatus(context, local, profile, binaryNumerals);
    const worktree =
      status === "enabled" ? await this.config(context, context.gitDir, "config.worktree") : null;
    const localValues = await this.values(context, local, profile, binaryNumerals);
    const worktreeValues = worktree
      ? await this.values(context, worktree, profile, binaryNumerals)
      : null;
    const localIncludes = await this.includes(context, local);
    const worktreeIncludes = worktree ? await this.includes(context, worktree) : null;
    await this.unchanged(context, local);
    if (worktree) await this.unchanged(context, worktree);
    await this.admit(context);
    return {
      local,
      worktree,
      version,
      status,
      localValues,
      worktreeValues,
      localIncludes,
      worktreeIncludes,
    };
  }
  private fingerprint(context: RepositorySettingsContext, facts: Facts) {
    return createHmac("sha256", this.secret)
      .update(JSON.stringify([binding(context), facts]))
      .digest("hex");
  }
  private page(context: RepositorySettingsContext, facts: Facts) {
    const now = Date.now();
    for (const [key, value] of this.selections)
      if (value.expiresAt <= now) this.selections.delete(key);
    while (this.selections.size >= 128)
      this.selections.delete(this.selections.keys().next().value!);
    const settingsToken = randomBytes(32).toString("hex"),
      expiresAt = now + 60000;
    this.selections.set(settingsToken, {
      context: binding(context),
      facts: this.fingerprint(context, facts),
      expiresAt,
      local: facts.local,
      worktree: facts.worktree,
    });
    const values = facts.localValues,
      wt = facts.worktreeValues;
    return GitToolsRepositorySettingsSchema.parse({
      workspaceId: context.workspaceId,
      scope: "repository-local",
      settingsToken,
      expiresAt: new Date(expiresAt).toISOString(),
      worktreeStatus: facts.status,
      localIncludes: facts.localIncludes,
      worktreeIncludes: facts.worktreeIncludes,
      rows: [
        { key: "user.name", local: values.userName, worktree: wt?.userName ?? null },
        { key: "user.email", local: values.userEmail, worktree: wt?.userEmail ?? null },
        { key: "core.autocrlf", local: values.autoCrlf, worktree: wt?.autoCrlf ?? null },
        { key: "core.safecrlf", local: values.safeCrlf, worktree: wt?.safeCrlf ?? null },
        {
          key: "init.defaultBranch",
          local: values.defaultBranch,
          worktree: wt?.defaultBranch ?? null,
        },
      ],
    });
  }
  async details(context: RepositorySettingsContext) {
    return this.page(context, await this.facts(context));
  }
  private requireSelection(context: RepositorySettingsContext, token: string, facts: Facts) {
    const selected = this.selections.get(token);
    if (
      !selected ||
      selected.expiresAt <= Date.now() ||
      selected.context !== binding(context) ||
      selected.facts !== this.fingerprint(context, facts)
    )
      fail("STALE");
  }
  async confirmDelivery(context: RepositorySettingsContext, page: GitToolsRepositorySettings) {
    const facts = await this.facts(context);
    this.requireSelection(context, page.settingsToken, facts);
    await this.admit(context);
  }
  /** Final retained file fence after the caller's last Git observation. Runs no Git command. */
  async confirmRetainedDelivery(
    context: RepositorySettingsContext,
    page: GitToolsRepositorySettings,
  ) {
    const selected = this.selections.get(page.settingsToken);
    if (!selected || selected.expiresAt <= Date.now() || selected.context !== binding(context))
      fail("STALE");
    await this.unchanged(context, selected.local);
    if (selected.worktree) await this.unchanged(context, selected.worktree);
    await this.admit(context);
  }
  async set(context: RepositorySettingsContext, supplied: SettingOperation) {
    const operation = GitToolsOperationSchema.parse(supplied);
    if (operation.kind !== "repositorySettingSet") fail("INVALID_REQUEST");
    await this.admit(context, true);
    const facts = await this.facts(context);
    this.requireSelection(context, operation.settingsToken, facts);
    const row = this.page(context, facts).rows.find((item) => item.key === operation.key)!;
    if (facts.status === "unavailable" || row.local.status === "unavailable")
      fail("VALUE_UNAVAILABLE");
    if (operation.key === "init.defaultBranch" && operation.value !== null)
      await this.git(context, ["check-ref-format", "--branch", operation.value], 1024);
    await this.ports.beforeWrite(context);
    await this.unchanged(context, facts.local);
    if (facts.worktree) await this.unchanged(context, facts.worktree);
    await this.admit(context, true);
    this.requireSelection(context, operation.settingsToken, facts);
    const selected = this.selections.get(operation.settingsToken)!;
    this.selections.delete(operation.settingsToken);
    let launched = false;
    try {
      const assertSource = await this.ports.admitLaunch(context);
      if (operation.value !== null || row.local.status !== "unset") {
        const action =
          operation.value === null
            ? ["--unset-all", operation.key]
            : ["--replace-all", operation.key, operation.value];
        await this.ports.git(
          context,
          ["config", "--no-includes", "--file", path.join(context.common, "config"), ...action],
          65536,
          [0],
          () => {
            if (this.retired || this.ports.signal.aborted) fail("DENIED");
            if (selected.expiresAt <= Date.now()) fail("STALE");
            assertSource();
            this.assertConfig(facts.local);
            if (facts.worktree) this.assertConfig(facts.worktree);
            launched = true;
          },
        );
      }
      await this.ports.afterWrite(context);
      const current = await this.facts(context),
        page = this.page(context, current);
      const local = page.rows.find((item) => item.key === operation.key)!.local;
      if (
        operation.value === null
          ? local.status !== "unset"
          : local.status !== "value" || local.value !== operation.value
      )
        fail("SOURCE_CHANGED");
      if (
        current.status !== facts.status ||
        (facts.worktree && current.worktree?.identity !== facts.worktree.identity)
      )
        fail("SOURCE_CHANGED");
      await this.ports.afterWrite(context);
      await this.admit(context, true);
      return page;
    } catch (error) {
      if (!launched) throw error;
      throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED", { cause: error });
    }
  }
}
