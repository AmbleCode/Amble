import { promises as fs } from "node:fs";
import {
  GitToolsRemoteTagProtectionDecisionSchema,
  type GitToolsRemoteTagProtectionDecision,
  type GitToolsRemoteTagProtectionKey,
} from "@getpaseo/protocol/git-tools";
import { z } from "zod";
import { writeJsonFileAtomic } from "./atomic-file.js";

interface Source {
  projectId: string;
  rootPath: string;
  createdAt: string;
}
const RowSchema = z
  .object({
    projectId: z.string().min(1),
    rootPath: z.string().min(1),
    createdAt: z.string().min(1),
    decision: GitToolsRemoteTagProtectionDecisionSchema,
  })
  .strict();
type Row = z.infer<typeof RowSchema>;
function sourceKey(source: Source) {
  return JSON.stringify([source.projectId, source.rootPath, source.createdAt]);
}
function decisionKey(key: GitToolsRemoteTagProtectionKey) {
  return JSON.stringify([key.remote, key.destinationIdentity, key.ref]);
}
const FileSchema = z
  .object({ version: z.literal(1), rows: z.array(RowSchema).max(100000) })
  .strict()
  .refine(({ rows }) => {
    const keys = new Set<string>();
    const counts = new Map<string, number>();
    for (const row of rows) {
      const source = sourceKey(row);
      const key = JSON.stringify([source, decisionKey(row.decision)]);
      const count = (counts.get(source) ?? 0) + 1;
      if (keys.has(key) || count > 1000) return false;
      counts.set(source, count);
      keys.add(key);
    }
    return true;
  });
function unavailable(): never {
  throw new Error("GIT_TOOLS_PROJECT_POLICY_UNAVAILABLE");
}
function unknown(): never {
  throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
}

/** Separate bytes for old-host compatibility; all writes use ProjectRegistry's existing queue. */
export class ProjectRemoteTagPolicy {
  private rows: Row[] = [];
  private loading?: Promise<void>;
  private uncertain = false;
  constructor(
    private readonly filePath: string,
    private readonly write = writeJsonFileAtomic,
  ) {}
  private async load() {
    if (this.uncertain) unknown();
    this.loading ??= (async () => {
      try {
        const bytes = await fs.readFile(this.filePath, "utf8");
        this.rows = FileSchema.parse(JSON.parse(bytes)).rows;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        // A damaged policy file never becomes an empty unprotected registry.
        unavailable();
      }
    })();
    await this.loading;
    if (this.uncertain) unknown();
  }
  async read(source: Source, key: GitToolsRemoteTagProtectionKey) {
    await this.load();
    const entry = this.rows.find(
      (row) =>
        sourceKey(row) === sourceKey(source) && decisionKey(row.decision) === decisionKey(key),
    );
    return entry ? GitToolsRemoteTagProtectionDecisionSchema.parse(entry.decision) : null;
  }
  /** Caller holds the existing project mutation queue throughout prepare/write/commit. */
  async prepare(
    source: Source,
    entry: GitToolsRemoteTagProtectionDecision,
    expectedRevision: string | null,
  ) {
    const previous = await this.read(source, entry);
    if ((previous?.revision ?? null) !== expectedRevision)
      throw new Error("GIT_TOOLS_PROJECT_POLICY_STALE");
    const rows = this.rows.filter(
      (row) =>
        sourceKey(row) !== sourceKey(source) || decisionKey(row.decision) !== decisionKey(entry),
    );
    if (rows.filter((row) => sourceKey(row) === sourceKey(source)).length >= 1000)
      throw new Error("GIT_TOOLS_PROJECT_POLICY_OUTPUT_LIMIT");
    const next = FileSchema.parse({
      version: 1,
      rows: [
        ...rows,
        {
          projectId: source.projectId,
          rootPath: source.rootPath,
          createdAt: source.createdAt,
          decision: entry,
        },
      ],
    });
    return {
      write: async () => {
        try {
          await this.write(this.filePath, next);
        } catch {
          // Only tag policy is uncertain; unchanged project and branch bytes retain their owners.
          this.uncertain = true;
          unknown();
        }
      },
      commit: () => {
        this.rows = next.rows;
      },
    };
  }
}
