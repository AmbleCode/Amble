import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writeJsonFileAtomic } from "../../atomic-file.js";
import type { TeamResult } from "./index.js";
import { ModelChoiceSchema } from "./model-selection.js";

const AssignmentSchema = z.object({
  title: z.string(),
  objective: z.string(),
  provider: z.string(),
  workspaceId: z.string().optional(),
  /** Additive: the delegating model's tier intent and reason; absent in older records. */
  modelChoice: ModelChoiceSchema.optional(),
});
const RecordSchema = z.object({
  version: z.literal(1),
  teamId: z.string(),
  parentId: z.string(),
  requestId: z.string(),
  digest: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  phase: z.enum(["prepared", "launching", "settled"]),
  initialDispatch: z.enum(["immediate", "queued"]).optional(),
  assignments: z.array(AssignmentSchema.extend({ agentId: z.string().optional() })),
  result: z
    .object({
      success: z.boolean(),
      requested: z.number().int().positive(),
      started: z.number().int().nonnegative(),
      queued: z.number().int().nonnegative().optional(),
      queueRequestId: z.string().optional(),
      workers: z.array(
        z.object({
          index: z.number().int().nonnegative(),
          agentId: z.string().optional(),
          createdAgentId: z.string().optional(),
          error: z.string().optional(),
        }),
      ),
    })
    .optional(),
});

export type TeamAssignment = z.infer<typeof AssignmentSchema>;
export type TeamAssignmentRecord = z.infer<typeof RecordSchema>;
export type DurableTeamResult = TeamResult & {
  teamId: string;
  requestId: string;
  replayed: boolean;
  recoveryRequired: boolean;
};
export interface TeamLaunchJournal {
  teamId: string;
  initialDispatch: "immediate" | "queued";
  admitted(resolvedProviders?: readonly string[]): Promise<void>;
  created(index: number, agentId: string): Promise<void>;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Canonical input identity; credentials/settings are hashed, never copied to the journal. */
export function teamAssignmentDigest(value: unknown): string {
  const canonical = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(canonical);
    if (input && typeof input === "object")
      return Object.fromEntries(
        Object.entries(input)
          .sort(([a], [b]) => a.localeCompare(b))
          .filter(([, item]) => item !== undefined)
          .map(([key, item]) => [key, canonical(item)]),
      );
    return input;
  };
  return hash(JSON.stringify(canonical(value)));
}

function invalid(message: string): Error {
  return new Error(`AGENT_MULTITASK_DISPATCH_INVALID: ${message}`);
}

/** Durable launch metadata only. AgentManager remains the execution/recovery owner. */
export class TeamAssignmentStore {
  private launches = new Map<string, Promise<DurableTeamResult>>();
  private writes = new Map<string, Promise<void>>();

  constructor(private readonly directory: string) {}

  private location(parentId: string, requestId: string): string {
    return path.join(this.directory, hash(parentId), `${hash(requestId)}.json`);
  }

  async get(parentId: string, requestId: string): Promise<TeamAssignmentRecord | null> {
    try {
      const record = RecordSchema.parse(
        JSON.parse(await fs.readFile(this.location(parentId, requestId), "utf8")),
      );
      if (record.parentId !== parentId || record.requestId !== requestId)
        throw invalid("Stored team identity does not match its owner.");
      return record;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw invalid(
        "The saved team cannot be read. Preserve its record and inspect existing workers before retrying.",
      );
    }
  }

  async list(parentId: string): Promise<TeamAssignmentRecord[]> {
    let files: string[];
    const directory = path.join(this.directory, hash(parentId));
    try {
      files = await fs.readdir(directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw invalid("Saved teams cannot be listed.");
    }
    const records = await Promise.all(
      files
        .filter((name) => /^[a-f0-9]{64}\.json$/.test(name))
        .map(async (name) => {
          const record = RecordSchema.parse(
            JSON.parse(await fs.readFile(path.join(directory, name), "utf8")),
          );
          if (record.parentId !== parentId) throw invalid("Stored team owner does not match.");
          return record;
        }),
    ).catch(() => {
      throw invalid(
        "A saved team cannot be read. Preserve its record and inspect existing workers before retrying.",
      );
    });
    return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private async save(record: TeamAssignmentRecord): Promise<void> {
    const location = this.location(record.parentId, record.requestId);
    try {
      await fs.mkdir(path.dirname(location), { recursive: true, mode: 0o700 });
      await writeJsonFileAtomic(location, record);
    } catch {
      throw invalid(
        "Could not save this team's launch state. Inspect existing workers before retrying; no initial prompt is sent without its saved association.",
      );
    }
  }

  private update(record: TeamAssignmentRecord, mutate: () => void): Promise<void> {
    const previous = this.writes.get(record.teamId) ?? Promise.resolve();
    const next = previous.then(async () => {
      mutate();
      record.updatedAt = new Date().toISOString();
      await this.save(record);
      return undefined;
    });
    this.writes.set(record.teamId, next);
    return next;
  }

  async flush(): Promise<void> {
    await Promise.allSettled(this.writes.values());
  }

  run(input: {
    parentId: string;
    requestId: string;
    digest: string;
    assignments: TeamAssignment[];
    initialDispatch?: "immediate" | "queued";
    launch(journal: TeamLaunchJournal): Promise<TeamResult>;
  }): Promise<DurableTeamResult> {
    const key = hash(JSON.stringify([input.parentId, input.requestId]));
    const existing = this.launches.get(key);
    // The disk digest is checked after a simultaneous first caller settles too.
    if (existing) return existing.then(() => this.run(input));
    const operation = this.execute(input, key);
    this.launches.set(key, operation);
    void operation
      .finally(() => {
        if (this.launches.get(key) === operation) this.launches.delete(key);
        this.writes.delete(key);
      })
      .catch(() => undefined);
    return operation;
  }

  private async execute(
    input: {
      parentId: string;
      requestId: string;
      digest: string;
      assignments: TeamAssignment[];
      initialDispatch?: "immediate" | "queued";
      launch(journal: TeamLaunchJournal): Promise<TeamResult>;
    },
    teamId: string,
  ): Promise<DurableTeamResult> {
    let record = await this.get(input.parentId, input.requestId);
    if (record && record.digest !== input.digest) {
      if (record.phase !== "prepared")
        throw invalid(
          "This requestId already belongs to different assignments. Inspect the saved team or use a new requestId for new work.",
        );
      record = null; // Admission failed before effects; corrected assignments can retry.
    }
    if (record && record.phase !== "prepared") {
      const result = record.result ?? {
        success: false,
        requested: record.assignments.length,
        started: 0,
        workers: record.assignments.map((assignment, index) => ({
          index,
          createdAgentId: assignment.agentId,
          error:
            "AGENT_MULTITASK_DISPATCH_INVALID: Interrupted launch. Inspect the saved team and existing worker conversations before continuing; no work was replayed.",
        })),
      };
      return {
        ...result,
        teamId,
        requestId: input.requestId,
        replayed: true,
        recoveryRequired: !record.result || !record.result.success,
      };
    }
    record ??= {
      version: 1,
      teamId,
      parentId: input.parentId,
      requestId: input.requestId,
      digest: input.digest,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      phase: "prepared",
      assignments: input.assignments,
      ...(input.initialDispatch ? { initialDispatch: input.initialDispatch } : {}),
    };
    await this.save(record);
    const current = record;
    const result = await input.launch({
      teamId,
      initialDispatch: current.initialDispatch ?? "immediate",
      admitted: (resolvedProviders) =>
        this.update(current, () => {
          if (resolvedProviders) {
            if (resolvedProviders.length !== current.assignments.length)
              throw invalid("Provide a resolved provider/model for every admitted assignment.");
            current.assignments.forEach((assignment, index) => {
              assignment.provider = resolvedProviders[index];
            });
          }
          current.phase = "launching";
        }),
      created: (index, agentId) =>
        this.update(current, () => {
          current.assignments[index].agentId = agentId;
        }),
    });
    await this.update(current, () => {
      current.result = result;
      current.phase = "settled";
    });
    return {
      ...result,
      teamId,
      requestId: input.requestId,
      replayed: false,
      recoveryRequired: !result.success,
    };
  }
}
