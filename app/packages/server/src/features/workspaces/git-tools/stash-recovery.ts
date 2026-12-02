import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  GitToolsStashRecoveryCandidatesSchema,
  type GitToolsStashRecoveryCandidates,
} from "@getpaseo/protocol/git-tools";
import { StashDetails, type StashReadPorts } from "./stash-details.js";
import type { RepositoryReadContext } from "./repository-reads.js";
import { boundedReadResult } from "./parsed-diff.js";

interface Scan {
  token: string;
  binding: string;
  expiresAtMs: number;
  stashRef: string;
  commits: string[];
  position: number;
  eligible: string[];
}
const fullOid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}

/** Session-private scan cursors issue ref-only recovery selections, never commands. */
export class StashRecovery {
  private readonly key = randomBytes(32);
  private readonly scans = new Map<string, Scan>();
  private readonly details: StashDetails;
  private readonly pagePaths = new WeakMap<GitToolsStashRecoveryCandidates, string[]>();
  private closed = false;
  constructor(
    private readonly ports: StashReadPorts,
    private readonly budgetMs = 10000,
  ) {
    this.details = new StashDetails(ports);
  }
  dispose() {
    this.closed = true;
    this.scans.clear();
  }
  private hash(value: string) {
    return createHmac("sha256", this.key).update(value).digest("hex");
  }
  private binding(context: RepositoryReadContext) {
    return this.hash(JSON.stringify([context.workspaceId, context.cwd, context.sourceGeneration]));
  }
  private async admit(context: RepositoryReadContext) {
    if (this.closed || !(await this.ports.authorize(context)) || this.closed) fail("DENIED");
  }
  private same(a: string, b: string) {
    return (
      /^[a-f0-9]{64}$/.test(a) &&
      /^[a-f0-9]{64}$/.test(b) &&
      timingSafeEqual(Buffer.from(a), Buffer.from(b))
    );
  }
  private cursor(scan: Scan, offset: number) {
    return `${scan.token}.${offset}.${this.hash(`stash-cursor:${scan.token}:${offset}:${scan.binding}:${scan.expiresAtMs}`)}`;
  }
  private candidate(scan: Scan, oid: string) {
    return this.hash(`stash-candidate:${scan.token}:${oid}`);
  }
  private lookup(context: RepositoryReadContext, token: string) {
    const scan = this.scans.get(token);
    if (!scan || scan.expiresAtMs <= Date.now() || !this.same(scan.binding, this.binding(context)))
      fail("STALE_STASH_SCAN");
    return scan;
  }
  private async stashRef(context: RepositoryReadContext) {
    const value = (
      await this.ports.git(context, ["for-each-ref", "--format=%(objectname)", "refs/stash"], 4096)
    ).trim();
    if (value && !fullOid.test(value)) fail("INVALID_READ_RESULT");
    await this.admit(context);
    return value;
  }
  private async create(context: RepositoryReadContext): Promise<Scan> {
    await this.admit(context);
    const stashRef = await this.stashRef(context);
    const raw = await this.ports.git(
      context,
      ["--no-replace-objects", "fsck", "--no-reflogs", "--unreachable", "--no-progress"],
      1048576,
    );
    await this.admit(context);
    const commits = new Set<string>();
    for (const line of raw.split("\n").filter(Boolean)) {
      const row = /^(?:unreachable|dangling) (commit|tree|blob|tag) ([a-f0-9]+)$/.exec(line.trim());
      if (!row || !fullOid.test(row[2]!)) fail("STASH_SCAN_UNAVAILABLE");
      if (row[1] === "commit") commits.add(row[2]!);
    }
    if (commits.size > 10000) fail("OUTPUT_LIMIT");
    if (stashRef !== (await this.stashRef(context))) fail("STALE_STASH_SCAN");
    for (const [token, scan] of this.scans)
      if (scan.expiresAtMs <= Date.now()) this.scans.delete(token);
    if (this.scans.size >= 4) this.scans.delete(this.scans.keys().next().value!);
    const binding = this.binding(context);
    const scan: Scan = {
      token: this.hash(randomBytes(32).toString("hex") + binding),
      binding,
      expiresAtMs: Date.now() + 300000,
      stashRef,
      commits: [...commits].sort(),
      position: 0,
      eligible: [],
    };
    this.scans.set(scan.token, scan);
    return scan;
  }
  async read(
    context: RepositoryReadContext,
    query: { limit?: number; cursor?: string },
  ): Promise<GitToolsStashRecoveryCandidates> {
    await this.admit(context);
    return this.ports.withRepositoryRead(context, async () => {
      const limit = query.limit ?? 50;
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail("INVALID_READ_QUERY");
      let scan: Scan,
        offset = 0;
      if (query.cursor) {
        const fields = /^([a-f0-9]{64})\.(\d{1,5})\.([a-f0-9]{64})$/.exec(query.cursor);
        if (!fields) fail("INVALID_CURSOR");
        scan = this.lookup(context, fields[1]!);
        offset = Number(fields[2]);
        if (
          offset > scan.eligible.length ||
          String(offset) !== fields[2] ||
          !this.same(
            fields[3]!,
            this.hash(`stash-cursor:${scan.token}:${offset}:${scan.binding}:${scan.expiresAtMs}`),
          )
        )
          fail("INVALID_CURSOR");
      } else scan = await this.create(context);
      if (scan.stashRef !== (await this.stashRef(context))) fail("STALE_STASH_SCAN");
      const started = performance.now();
      let timeLimited = false;
      const scanCandidates = async (): Promise<void> => {
        // One eligible lookahead distinguishes the final page from a bounded page.
        while (scan.eligible.length < offset + limit + 1 && scan.position < scan.commits.length) {
          if (performance.now() - started >= this.budgetMs) {
            timeLimited = true;
            break;
          }
          await this.admit(context);
          const oid = scan.commits[scan.position]!;
          try {
            await this.details.details(context, { oid });
            scan.eligible.push(oid);
          } catch (error) {
            if (!(error instanceof Error) || error.message !== "GIT_TOOLS_NOT_STASH_SHAPED")
              throw error;
          }
          scan.position++;
        }
      };
      await scanCandidates();
      const entries: GitToolsStashRecoveryCandidates["entries"] = [];
      const outgoingPaths = new Set<string>();
      const appendEntries = async (): Promise<void> => {
        for (const oid of scan.eligible.slice(offset, offset + limit)) {
          const detail = await this.details.details(context, { oid });
          for (const component of detail.components)
            for (const file of component.files) {
              outgoingPaths.add(file.path);
              if (file.originalPath) outgoingPaths.add(file.originalPath);
            }
          entries.push({
            candidateId: this.candidate(scan, oid),
            oid,
            subject: detail.subject,
            createdAt: detail.createdAt,
            classification: detail.classification,
          });
        }
      };
      await appendEntries();
      if (scan.stashRef !== (await this.stashRef(context))) fail("STALE_STASH_SCAN");
      await this.admit(context);
      const admitOutgoingPaths = async (): Promise<void> => {
        for (const candidate of outgoingPaths)
          if (!(await this.ports.authorizePath(context, candidate))) fail("PATH_DENIED");
      };
      await admitOutgoingPaths();
      await this.admit(context);
      this.lookup(context, scan.token);
      let truncated = false;
      const page = () => {
        const end = offset + entries.length;
        const complete = scan.position === scan.commits.length && end === scan.eligible.length;
        return GitToolsStashRecoveryCandidatesSchema.parse({
          workspaceId: context.workspaceId,
          entries,
          scanToken: scan.token,
          expiresAtMs: scan.expiresAtMs,
          scannedCount: scan.position,
          coverage: complete && !truncated ? "complete" : "partial",
          stoppedBy: scanStopReason(truncated, complete, timeLimited),
          ...(!complete || truncated ? { nextCursor: this.cursor(scan, end) } : {}),
        });
      };
      while (Buffer.byteLength(JSON.stringify(page())) > (this.ports.maxResponseBytes ?? 1048576)) {
        if (!entries.length) fail("OUTPUT_LIMIT");
        entries.pop();
        truncated = true;
        if (!entries.length) fail("OUTPUT_LIMIT");
      }
      const result = boundedReadResult(page(), this.ports.maxResponseBytes);
      const paths = [...outgoingPaths];
      if (
        paths.length > 10000 ||
        Buffer.byteLength(JSON.stringify(paths)) > (this.ports.maxResponseBytes ?? 1048576)
      )
        fail("OUTPUT_LIMIT");
      this.pagePaths.set(result, paths);
      return result;
    });
  }
  async assertPageSource(
    context: RepositoryReadContext,
    page: GitToolsStashRecoveryCandidates,
  ): Promise<void> {
    await this.admit(context);
    this.lookup(context, page.scanToken);
    const paths = this.pagePaths.get(page);
    if (!paths) fail("INVALID_READ_RESULT");
    for (const candidate of paths)
      if (!(await this.ports.authorizePath(context, candidate))) fail("PATH_DENIED");
    await this.admit(context);
    this.lookup(context, page.scanToken);
  }
  /** Called inside the native mutation lease before any fixed stash-store command. */
  async select(
    context: RepositoryReadContext,
    candidateId: string,
    scanToken: string,
  ): Promise<{ oid: string; stashRef: string }> {
    await this.admit(context);
    const scan = this.lookup(context, scanToken);
    const oid = scan.eligible.find((value) => this.same(candidateId, this.candidate(scan, value)));
    if (!oid) fail("INVALID_STASH_CANDIDATE");
    if (scan.stashRef !== (await this.stashRef(context))) fail("STALE_STASH_SCAN");
    const detail = await this.details.details(context, { oid });
    let indices: number[] = [];
    if (detail.membership.kind === "listed") indices = [detail.membership.index];
    else if (detail.membership.kind === "ambiguous") indices = detail.membership.indices;
    if (indices.some((index) => index >= 500)) fail("STASH_PROJECTION_UNAVAILABLE");
    await this.admit(context);
    if (scan.stashRef !== (await this.stashRef(context))) fail("STALE_STASH_SCAN");
    this.lookup(context, scan.token);
    return { oid, stashRef: scan.stashRef };
  }
}

function scanStopReason(
  truncated: boolean,
  complete: boolean,
  timeLimited: boolean,
): GitToolsStashRecoveryCandidates["stoppedBy"] {
  if (truncated) return "output-limit";
  if (complete) return "end";
  if (timeLimited) return "time-limit";
  return "candidate-limit";
}
