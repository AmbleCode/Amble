import { createHash, createHmac, randomBytes } from "node:crypto";
import path from "node:path";
import {
  captureRemoteConfig,
  confirmRemoteConfig,
  type RemoteConfigProof,
} from "./remote-config-proof.js";
import {
  GitToolsQuerySchema,
  GitToolsOperationSchema,
  GitToolsRemotePublicationSchema,
  GitToolsRemotePublicationResultSchema,
  type GitToolsQuery,
  type GitToolsOperation,
  type GitToolsRemotePublication,
  type GitToolsRemotePublicationResult,
} from "@getpaseo/protocol/git-tools";

export interface RemotePublicationContext {
  workspaceId: string;
  cwd: string;
  common: string;
  gitDir: string;
  head: string | null;
  sourceGeneration: string;
  stateToken: string;
}
export interface RemotePublicationPorts {
  /** The existing service lifetime/network controller; no helper-owned launcher. */
  signal: AbortSignal;
  /** Includes current registration/metadata and live Owner network permission, even for reads. */
  authorize(context: RemotePublicationContext, write: boolean): Promise<void>;
  /**
   * SHA-256 of the actual normalized/sanitized Git environment, including the
   * shared runner's discovery overlay. Refuses GIT_CONFIG and ambient command
   * configuration overrides; the five fixed runner/service entries are pinned
   * by the proof. Synchronous and private, with no Git or filesystem dispatch.
   */
  configEnvironmentIdentity(context: RemotePublicationContext): string;
  /** Complete bounded fixed metadata commands under the current common lease. */
  git(
    context: RemotePublicationContext,
    args: string[],
    maxBytes: number,
    acceptExitCodes?: number[],
  ): Promise<string>;
  /** Existing owned process tree inside the service's revocable networkContext. */
  networkGit(
    context: RemotePublicationContext,
    args: string[],
    maxBytes: number,
    beforeSpawn?: () => void,
  ): Promise<string>;
  beforeWrite(context: RemotePublicationContext): Promise<void>;
  afterWrite(context: RemotePublicationContext): Promise<void>;
}
type Query = Extract<GitToolsQuery, { kind: "remotePublicationPreview" }>;
type Operation = Extract<
  GitToolsOperation,
  { kind: "tagPublish" | "remoteBranchDelete" | "remoteTagDelete" }
>;
interface LocalFacts {
  config: string;
  proof: RemoteConfigProof;
  destination: string;
  localOid: string | null;
}
interface Selection {
  context: string;
  query: Query;
  local: LocalFacts;
  remoteOid: string | null;
  expiresAt: number;
}
interface Delivery {
  selection: Selection;
  result: GitToolsRemotePublicationResult;
  authorizeEffect?: () => Promise<(() => void) | void>;
}
const oidPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const flags = ["--no-lazy-fetch", "--no-replace-objects"];
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_REMOTE_PUBLICATION_${code}`);
}
function unknown(): never {
  throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
}
function binding(context: RemotePublicationContext) {
  return JSON.stringify([
    context.workspaceId,
    context.cwd,
    context.common,
    context.gitDir,
    context.head,
    context.sourceGeneration,
    context.stateToken,
  ]);
}
function bounded(value: string, maxBytes: number) {
  if (Buffer.byteLength(value, "utf8") > maxBytes) fail("OUTPUT_LIMIT");
  return value;
}
function singleLine(value: string) {
  const lines = value.replace(/\r?\n$/, "").split(/\r?\n/);
  if (lines.length !== 1 || !lines[0] || /[\p{Cc}\p{Cs}]/u.test(lines[0]))
    fail("DESTINATION_UNAVAILABLE");
  return lines[0];
}
function destination(value: string, cwd: string) {
  // A private observed URL is never returned to a client. Explicit helper syntax is not admitted.
  if (value.includes("::") || value.startsWith("-") || value.trim() !== value)
    fail("DESTINATION_UNAVAILABLE");
  if (path.isAbsolute(value)) return path.resolve(value);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      fail("DESTINATION_UNAVAILABLE");
    }
    if (
      !["https:", "ssh:", "git:", "file:"].includes(url.protocol) ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "ssh:" && url.username)
    )
      fail("DESTINATION_UNAVAILABLE");
    return value;
  }
  if (/^(?:[A-Za-z0-9._-]+@)?[A-Za-z0-9._-]+:[^\s]+$/.test(value)) return value;
  if (value.includes(":")) fail("DESTINATION_UNAVAILABLE");
  return path.resolve(cwd, value);
}
function eligibility(
  query: Query,
  localOid: string | null,
  remoteOid: string | null,
): GitToolsRemotePublication["eligibility"] {
  if (query.action !== "tagPublish") {
    if (remoteOid !== null) return "ready";
    return query.action === "remoteTagDelete" ? "remote-tag-absent" : "remote-branch-absent";
  }
  if (remoteOid === null) return "ready";
  return remoteOid === localOid ? "already-published" : "remote-tag-exists";
}
function effect(operation: Operation, already: boolean): GitToolsRemotePublicationResult["effect"] {
  if (operation.kind !== "tagPublish") return "deleted";
  return already ? "already-published" : "published";
}

/** Actual fixed Git effects. The service owns the common lease, network controller and typed errors. */
export class RemotePublication {
  private readonly secret = randomBytes(32);
  private readonly selections = new Map<string, Selection>();
  private readonly deliveries = new WeakMap<GitToolsRemotePublicationResult, Delivery>();
  private retired = false;
  constructor(private readonly ports: RemotePublicationPorts) {}
  dispose() {
    this.retired = true;
    this.selections.clear();
  }
  private async admit(context: RemotePublicationContext, write = false) {
    if (this.retired || this.ports.signal.aborted) fail("DENIED");
    await this.ports.authorize(context, write);
    if (this.retired || this.ports.signal.aborted) fail("DENIED");
  }
  private async git(
    context: RemotePublicationContext,
    args: string[],
    limit = 8192,
    codes?: number[],
  ) {
    await this.admit(context);
    const value = bounded(await this.ports.git(context, [...flags, ...args], limit, codes), limit);
    await this.admit(context);
    return value;
  }
  private async network(context: RemotePublicationContext, args: string[], write = false) {
    await this.admit(context, write);
    const value = bounded(await this.ports.networkGit(context, [...flags, ...args], 65536), 65536);
    await this.admit(context, write);
    return value;
  }
  private async local(context: RemotePublicationContext, query: Query): Promise<LocalFacts> {
    const proof = await captureRemoteConfig(context, this.configPorts(context));
    // A configured URL prevents Git from selecting unretained legacy remotes/
    // or branches/ files. Empty URL reset entries do not establish that proof.
    if (!proof.configuredUrlRemotes.includes(query.remote)) fail("DESTINATION_UNAVAILABLE");
    const keys = proof.keys;
    // The first slice refuses unresolved rewrite/helper semantics rather than guessing a target.
    if (
      keys.some(
        (key) =>
          /^url\..*\.(?:insteadof|pushinsteadof)$/i.test(key) ||
          key.toLowerCase() === `remote.${query.remote}.vcs`.toLowerCase(),
      )
    )
      fail("DESTINATION_UNAVAILABLE");
    const raw = await this.git(context, ["remote", "get-url", "--push", "--all", query.remote]);
    const target = destination(singleLine(raw), context.cwd);
    let localOid: string | null = null;
    if (query.action === "tagPublish") {
      const rows = (
        await this.git(context, [
          "for-each-ref",
          "--format=%(refname)%00%(objectname)%00%(symref)",
          query.ref,
        ])
      )
        .split("\n")
        .filter(Boolean)
        .map((line) => line.split("\0"));
      const selected = rows.filter((row) => row[0] === query.ref);
      if (
        rows.some((row) => row.length !== 3) ||
        selected.length !== 1 ||
        !oidPattern.test(selected[0]![1]!) ||
        selected[0]![2]
      )
        fail("LOCAL_TAG_UNAVAILABLE");
      localOid = selected[0]![1]!;
      await this.git(context, ["cat-file", "-e", `${localOid}^{object}`]);
    }
    await confirmRemoteConfig(proof, this.configPorts(context));
    return { config: proof.signature, proof, destination: target, localOid };
  }
  private configPorts(context: RemotePublicationContext) {
    return {
      admit: () => this.admit(context),
      git: (args: string[], maximum: number, codes?: number[]) =>
        this.git(context, args, maximum, codes),
      environmentIdentity: () => this.ports.configEnvironmentIdentity(context),
    };
  }
  private sameLocal(left: LocalFacts, right: LocalFacts) {
    if (
      left.config !== right.config ||
      left.destination !== right.destination ||
      left.localOid !== right.localOid
    )
      fail("STALE");
  }
  private async advertised(context: RemotePublicationContext, query: Query, local: LocalFacts) {
    const text = await this.network(context, [
      "ls-remote",
      "--refs",
      "--",
      local.destination,
      query.ref,
    ]);
    const rows = text.split("\n").filter(Boolean);
    if (!rows.length) return null;
    if (rows.length !== 1) fail("INVALID_ADVERTISEMENT");
    const fields = rows[0]!.split("\t");
    if (fields.length !== 2 || fields[1] !== query.ref || !oidPattern.test(fields[0]!))
      fail("INVALID_ADVERTISEMENT");
    return fields[0]!;
  }
  private async observe(context: RemotePublicationContext, query: Query, expected?: LocalFacts) {
    const local = await this.local(context, query);
    if (expected) this.sameLocal(expected, local);
    const remoteOid = await this.advertised(context, query, local);
    this.sameLocal(local, await this.local(context, query));
    await this.admit(context);
    return { local, remoteOid };
  }
  private retain(selection: Selection) {
    for (const [token, previous] of this.selections)
      if (previous.expiresAt <= Date.now()) this.selections.delete(token);
    while (this.selections.size >= 128)
      this.selections.delete(this.selections.keys().next().value!);
    const nonce = randomBytes(16).toString("hex");
    const token = createHmac("sha256", this.secret)
      .update(JSON.stringify([nonce, selection]))
      .digest("hex");
    this.selections.set(token, selection);
    return token;
  }
  async preview(
    context: RemotePublicationContext,
    input: Query,
  ): Promise<GitToolsRemotePublication> {
    await this.admit(context);
    const query = GitToolsQuerySchema.parse(input);
    if (query.kind !== "remotePublicationPreview") fail("INVALID_REQUEST");
    const facts = await this.observe(context, query);
    const expiresAt = Date.now() + 300000;
    const reviewToken = this.retain({ context: binding(context), query, ...facts, expiresAt });
    return GitToolsRemotePublicationSchema.parse({
      workspaceId: context.workspaceId,
      remote: query.remote,
      action: query.action,
      ref: query.ref,
      localOid: facts.local.localOid,
      remoteOid: facts.remoteOid,
      reviewToken,
      expiresAt: new Date(expiresAt).toISOString(),
      eligibility: eligibility(query, facts.local.localOid, facts.remoteOid),
    });
  }
  async confirmReadDelivery(context: RemotePublicationContext, page: GitToolsRemotePublication) {
    await this.admit(context);
    const selection = this.selections.get(page.reviewToken);
    if (!selection || selection.context !== binding(context) || selection.expiresAt <= Date.now())
      fail("STALE");
    this.sameLocal(selection.local, await this.local(context, selection.query));
    await this.admit(context);
    if (this.selections.get(page.reviewToken) !== selection || selection.expiresAt <= Date.now())
      fail("STALE");
  }
  /** Cleanup pins a remote base observation without granting a base mutation. */
  async confirmAdvertisedReadDelivery(
    context: RemotePublicationContext,
    page: GitToolsRemotePublication,
  ) {
    await this.confirmReadDelivery(context, page);
    const selected = this.selections.get(page.reviewToken)!;
    const observed = await this.observe(context, selected.query, selected.local);
    this.sameLocal(selected.local, observed.local);
    if (observed.remoteOid !== selected.remoteOid) fail("STALE");
    await this.admit(context);
    const fence = () => {
      if (
        this.retired ||
        this.ports.signal.aborted ||
        this.selections.get(page.reviewToken) !== selected ||
        selected.expiresAt <= Date.now() ||
        selected.context !== binding(context)
      )
        fail("STALE");
    };
    fence();
    return fence;
  }
  /** Opaque identity of the exact proven push destination; never exposes its URL. */
  reviewDestinationIdentity(context: RemotePublicationContext, page: GitToolsRemotePublication) {
    const selection = this.selections.get(page.reviewToken);
    if (
      !selection ||
      selection.context !== binding(context) ||
      selection.expiresAt <= Date.now() ||
      selection.query.remote !== page.remote ||
      selection.query.ref !== page.ref ||
      (selection.query.action !== "remoteBranchDelete" &&
        selection.query.action !== "remoteTagDelete") ||
      selection.query.action !== page.action ||
      selection.remoteOid !== page.remoteOid
    )
      fail("STALE");
    const target = selection.local.destination;
    // URL parsing normalizes host/default-port spelling. SCP and filesystem forms
    // retain their proven Git transport semantics; no cross-transport equivalence.
    const canonical = /^[a-z][a-z0-9+.-]*:\/\//i.test(target) ? new URL(target).href : target;
    return createHash("sha256").update(`amble-git-destination-v1\0${canonical}`).digest("hex");
  }
  retireReview(token: string) {
    this.selections.delete(token);
  }
  /** Policy edits consume their network observation without performing a Git effect. */
  async consumeProtectionReview(
    context: RemotePublicationContext,
    page: GitToolsRemotePublication,
  ) {
    await this.admit(context, true);
    const destinationIdentity = this.reviewDestinationIdentity(context, page);
    const selection = this.selections.get(page.reviewToken)!;
    this.selections.delete(page.reviewToken);
    const confirm = async () => {
      if (selection.expiresAt <= Date.now()) fail("STALE");
      const observed = await this.observe(context, selection.query, selection.local);
      this.sameLocal(selection.local, observed.local);
      if (selection.remoteOid !== observed.remoteOid || selection.expiresAt <= Date.now())
        fail("STALE");
      await this.admit(context, true);
    };
    await confirm();
    return { destinationIdentity, confirm };
  }
  private selected(context: RemotePublicationContext, operation: Operation) {
    const selection = this.selections.get(operation.reviewToken);
    if (
      !selection ||
      selection.expiresAt <= Date.now() ||
      selection.context !== binding(context) ||
      selection.query.action !== operation.kind ||
      selection.query.remote !== operation.remote ||
      selection.query.ref !== operation.ref ||
      (operation.kind === "tagPublish"
        ? selection.local.localOid !== operation.localOid
        : selection.remoteOid !== operation.remoteOid)
    )
      fail("STALE");
    return selection;
  }
  private async verifyResult(context: RemotePublicationContext, delivery: Delivery) {
    try {
      const observed = await this.observe(
        context,
        delivery.selection.query,
        delivery.selection.local,
      );
      this.sameLocal(delivery.selection.local, observed.local);
      if (observed.remoteOid !== delivery.result.remoteOid) unknown();
      await delivery.authorizeEffect?.();
      await this.ports.afterWrite(context);
      this.sameLocal(delivery.selection.local, await this.local(context, delivery.selection.query));
      await this.ports.afterWrite(context);
      await confirmRemoteConfig(delivery.selection.local.proof, this.configPorts(context));
      await this.admit(context, true);
      await delivery.authorizeEffect?.();
    } catch {
      unknown();
    }
  }
  async execute(
    context: RemotePublicationContext,
    input: Operation,
    authorizeEffect?: () => Promise<(() => void) | void>,
  ): Promise<GitToolsRemotePublicationResult> {
    await this.admit(context, true);
    const operation = GitToolsOperationSchema.parse(input);
    if (
      operation.kind !== "tagPublish" &&
      operation.kind !== "remoteBranchDelete" &&
      operation.kind !== "remoteTagDelete"
    )
      fail("INVALID_REQUEST");
    const selected = this.selected(context, operation);
    // Consume an admitted exact selection before any await or failure. Recovery needs a new preview.
    this.selections.delete(operation.reviewToken);
    if (
      operation.kind === "tagPublish" &&
      selected.remoteOid !== null &&
      selected.remoteOid !== operation.localOid
    )
      fail("TAG_EXISTS");
    await this.ports.beforeWrite(context);
    const current = await this.observe(context, selected.query, selected.local);
    this.sameLocal(selected.local, current.local);
    if (selected.remoteOid !== current.remoteOid) fail("STALE");
    await this.ports.beforeWrite(context);
    this.sameLocal(selected.local, await this.local(context, selected.query));
    await this.admit(context, true);
    if (selected.expiresAt <= Date.now()) fail("STALE");
    const policyFence = await authorizeEffect?.();
    let dispatchDenied: unknown;
    const beforeSpawn = () => {
      try {
        if (selected.expiresAt <= Date.now()) fail("STALE");
        if (this.ports.signal.aborted) throw new Error("GIT_TOOLS_DENIED");
        if (typeof policyFence === "function") policyFence();
      } catch (error) {
        dispatchDenied = error;
        throw error;
      }
    };
    beforeSpawn();
    const already = operation.kind === "tagPublish" && current.remoteOid === operation.localOid;
    if (!already) {
      const expected = operation.kind === "tagPublish" ? "" : operation.remoteOid;
      const refspec =
        operation.kind === "tagPublish"
          ? `${operation.localOid}:${operation.ref}`
          : `:${operation.ref}`;
      try {
        bounded(
          await this.ports.networkGit(
            context,
            [
              ...flags,
              "-c",
              "push.followTags=false",
              "-c",
              "push.recurseSubmodules=no",
              "-c",
              "push.pushOption=",
              "push",
              "--porcelain",
              "--no-mirror",
              "--no-follow-tags",
              "--recurse-submodules=no",
              `--force-with-lease=${operation.ref}:${expected}`,
              "--",
              selected.local.destination,
              refspec,
            ],
            65536,
            beforeSpawn,
          ),
          65536,
        );
        await this.admit(context, true);
      } catch {
        if (dispatchDenied) throw dispatchDenied;
        unknown();
      }
    }
    const result = GitToolsRemotePublicationResultSchema.parse({
      workspaceId: context.workspaceId,
      remote: operation.remote,
      action: operation.kind,
      ref: operation.ref,
      localOid: operation.kind === "tagPublish" ? operation.localOid : null,
      selectedRemoteOid: selected.remoteOid,
      remoteOid: operation.kind === "tagPublish" ? operation.localOid : null,
      effect: effect(operation, already),
    });
    const delivery = { selection: selected, result, authorizeEffect };
    await this.verifyResult(context, delivery);
    this.deliveries.set(result, delivery);
    return result;
  }
  /** Invoke after the service's last snapshot/invalidation await; never retries an effect. */
  async confirmDelivery(
    context: RemotePublicationContext,
    result: GitToolsRemotePublicationResult,
  ) {
    const delivery = this.deliveries.get(result);
    if (!delivery || delivery.selection.context !== binding(context)) unknown();
    await this.verifyResult(context, delivery);
  }
  /** No Git calls; compose after the service finishes every Git observation. */
  async confirmRetainedReadDelivery(
    context: RemotePublicationContext,
    page: GitToolsRemotePublication,
  ) {
    const selection = this.selections.get(page.reviewToken);
    if (!selection || selection.context !== binding(context) || selection.expiresAt <= Date.now())
      fail("STALE");
    await confirmRemoteConfig(selection.local.proof, this.configPorts(context));
    if (this.selections.get(page.reviewToken) !== selection || selection.expiresAt <= Date.now())
      fail("STALE");
  }
  /** A failed retained proof after dispatch remains an unknown result, never a retry. */
  async confirmRetainedDelivery(
    context: RemotePublicationContext,
    result: GitToolsRemotePublicationResult,
  ) {
    try {
      const delivery = this.deliveries.get(result);
      if (!delivery || delivery.selection.context !== binding(context)) unknown();
      await confirmRemoteConfig(delivery.selection.local.proof, this.configPorts(context));
      await this.admit(context, true);
    } catch {
      unknown();
    }
  }
}
