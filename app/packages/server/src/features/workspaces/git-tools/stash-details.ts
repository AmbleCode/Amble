import {
  GitToolsStashDetailsSchema,
  GitToolsStashFileDiffSchema,
  GitToolsPathSchema,
  type GitToolsStashDetails,
  type GitToolsStashFileDiff,
  type GitToolsStashMembership,
  type GitToolsStashComponent,
} from "@getpaseo/protocol/git-tools";
import { CommitDetails } from "./commit-details.js";
import { boundedReadResult } from "./parsed-diff.js";
import type { RepositoryReadContext, RepositoryReadPorts } from "./repository-reads.js";

export interface StashReadPorts extends RepositoryReadPorts {
  sanitizeMetadata(value: string): string;
}
export interface StashFacts {
  oid: string;
  baseOid: string;
  indexOid: string;
  workingOid: string;
  untrackedOid: string | null;
  subject: string | null;
  createdAt: string | null;
}
const fullOid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}

/** Immutable stash components reuse the canonical commit parser and source ports. */
export class StashDetails {
  private readonly commits: CommitDetails;
  private readonly ports: StashReadPorts;
  constructor(ports: StashReadPorts) {
    // These DTOs name the original immutable objects, not an optional replacement view.
    this.ports = {
      ...ports,
      git: (context, args, maxBytes) =>
        ports.git(context, ["--no-replace-objects", ...args], maxBytes),
    };
    this.commits = new CommitDetails(this.ports);
  }
  private async admit(context: RepositoryReadContext, paths: string[] = []) {
    if (!(await this.ports.authorize(context))) fail("DENIED");
    for (const candidate of paths)
      if (
        !GitToolsPathSchema.safeParse(candidate).success ||
        !(await this.ports.authorizePath(context, candidate))
      )
        fail("PATH_DENIED");
  }
  private async parents(context: RepositoryReadContext, oid: string): Promise<string[]> {
    if (!fullOid.test(oid)) fail("INVALID_REF");
    await this.admit(context);
    let raw: string;
    try {
      raw = await this.ports.git(context, ["rev-list", "--parents", "-n", "1", oid, "--"], 8192);
    } catch (error) {
      if (error instanceof Error && error.message === "GIT_TOOLS_COMMAND_FAILED")
        fail("OBJECT_UNAVAILABLE");
      if (error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)) throw error;
      fail("OBJECT_UNAVAILABLE");
    }
    await this.admit(context);
    const fields = raw.trim().split(" ");
    if (fields[0] !== oid || fields.some((value) => !fullOid.test(value)))
      fail("OBJECT_UNAVAILABLE");
    return fields.slice(1);
  }
  async facts(context: RepositoryReadContext, oid: string): Promise<StashFacts> {
    await this.admit(context);
    const parents = await this.parents(context, oid);
    if (parents.length !== 2 && parents.length !== 3) fail("NOT_STASH_SHAPED");
    const [baseOid, indexOid, untracked] = parents;
    if (!baseOid || !indexOid) fail("NOT_STASH_SHAPED");
    const indexParents = await this.parents(context, indexOid);
    if (indexParents.length !== 1 || indexParents[0] !== baseOid) fail("NOT_STASH_SHAPED");
    if (untracked && (await this.parents(context, untracked)).length) fail("NOT_STASH_SHAPED");
    const metadata = await this.ports.git(
      context,
      ["show", "--no-show-signature", "-s", "--format=%s%x00%cI", oid, "--"],
      8192,
    );
    await this.admit(context);
    const [rawSubject, rawDate] = metadata.trimEnd().split("\0");
    const subject = GitToolsStashDetailsSchema.shape.subject.safeParse(
      this.ports.sanitizeMetadata(rawSubject ?? ""),
    );
    const createdAt = GitToolsStashDetailsSchema.shape.createdAt.safeParse(rawDate?.trim());
    return {
      oid,
      baseOid,
      indexOid,
      workingOid: oid,
      untrackedOid: untracked ?? null,
      subject: subject.success ? subject.data : null,
      createdAt: createdAt.success ? createdAt.data : null,
    };
  }
  async membership(context: RepositoryReadContext, oid: string): Promise<GitToolsStashMembership> {
    await this.admit(context);
    const rows = (
      await this.ports.git(context, ["stash", "list", "--format=%H", "-n", "10002"], 1048576)
    )
      .trim()
      .split("\n")
      .filter(Boolean);
    await this.admit(context);
    if (rows.length > 10001) fail("OUTPUT_LIMIT");
    if (rows.some((row) => !fullOid.test(row))) fail("INVALID_READ_RESULT");
    const indices = rows.flatMap((row, index) => (row === oid ? [index] : []));
    if (indices.length > 500) fail("OUTPUT_LIMIT");
    if (!indices.length) return { kind: "absent" };
    if (indices.length === 1) return { kind: "listed", index: indices[0]! };
    return { kind: "ambiguous", indices };
  }
  private component(facts: StashFacts, side: GitToolsStashComponent["side"]) {
    let oid = facts.untrackedOid;
    let parent: number | undefined;
    let fromOid: string | null = null;
    if (side === "index") {
      oid = facts.indexOid;
      parent = 1;
      fromOid = facts.baseOid;
    } else if (side === "working") {
      oid = facts.workingOid;
      parent = 2;
      fromOid = facts.indexOid;
    }
    return {
      oid,
      parent,
      basis: {
        fromOid,
        toOid: oid,
        comparison: side === "untracked" ? ("root" as const) : ("parent" as const),
      },
    };
  }
  async details(
    context: RepositoryReadContext,
    query: { oid: string },
  ): Promise<GitToolsStashDetails> {
    await this.admit(context);
    return this.ports.withRepositoryRead(context, async () => {
      const facts = await this.facts(context, query.oid);
      const membership = await this.membership(context, query.oid);
      const components: GitToolsStashComponent[] = [];
      for (const side of ["index", "working", "untracked"] as const) {
        const selected = this.component(facts, side);
        const list = selected.oid
          ? await this.commits.list(context, { oid: selected.oid, parent: selected.parent })
          : null;
        components.push({
          side,
          presence: selected.oid ? "present" : "absent",
          basis: selected.basis,
          files: list?.files ?? [],
        });
      }
      await this.admit(
        context,
        components.flatMap((component) =>
          component.files.flatMap((file) =>
            file.originalPath ? [file.path, file.originalPath] : [file.path],
          ),
        ),
      );
      return boundedReadResult(
        GitToolsStashDetailsSchema.parse({
          workspaceId: context.workspaceId,
          oid: facts.oid,
          membership,
          subject: facts.subject,
          createdAt: facts.createdAt,
          classification: membership.kind === "absent" ? "stash-shaped-candidate" : "stash",
          parents: {
            baseOid: facts.baseOid,
            indexOid: facts.indexOid,
            workingOid: facts.workingOid,
            untrackedOid: facts.untrackedOid,
          },
          components,
        }),
        this.ports.maxResponseBytes,
      );
    });
  }
  async diff(
    context: RepositoryReadContext,
    query: { oid: string; side: GitToolsStashComponent["side"]; path: string },
  ): Promise<GitToolsStashFileDiff> {
    await this.admit(context, [query.path]);
    return this.ports.withRepositoryRead(context, async () => {
      const facts = await this.facts(context, query.oid);
      const selected = this.component(facts, query.side);
      if (!selected.oid) fail("STASH_COMPONENT_ABSENT");
      const result = await this.commits.diff(context, {
        oid: selected.oid,
        parent: selected.parent,
        path: query.path,
      });
      const parsed = result.file;
      await this.admit(
        context,
        result.originalPath ? [result.path, result.originalPath] : [result.path],
      );
      return boundedReadResult(
        GitToolsStashFileDiffSchema.parse({
          workspaceId: context.workspaceId,
          oid: facts.oid,
          side: query.side,
          path: result.path,
          originalPath: result.originalPath,
          basis: selected.basis,
          text: result.text,
          file: parsed,
          binary: parsed ? parsed.status === "binary" : null,
        }),
        this.ports.maxResponseBytes,
      );
    });
  }
}
