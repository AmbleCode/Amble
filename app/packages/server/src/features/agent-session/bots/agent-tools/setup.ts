import { createHash } from "node:crypto";
import { z } from "zod";
import {
  SongAgentDescriptorSchema,
  type SongAgentDescriptor,
} from "@getpaseo/protocol/song-creation";
import { validateScheduleCadence } from "../../../../server/schedule/cron.js";

const id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:-]+$/);
/** Prompt of the automatic always-on run. It only uses the bot's existing grants. */
export const ALWAYS_ON_PROMPT =
  "Scheduled always-on run. Read your own instructions and your latest notes or INDEX file, do NEW work that moves your plan forward, record what you did, and end with a short summary for the owner.";

/**
 * Default always-on schedule: hourly at a stable per-bot minute (0-59, hashed from `seed`) so
 * bots do not all fire at :00. No timezone (the host default applies), no maxRuns, no expiry.
 */
export function defaultAlwaysOnSchedule(seed: string) {
  const minute = createHash("sha256").update(seed).digest().readUInt32BE(0) % 60;
  return { cron: `${minute} * * * *`, prompt: ALWAYS_ON_PROMPT };
}

/**
 * One-line, credential-free description of an unexpected setup error: its name, code and a
 * bounded message with key-like tokens removed.
 */
export function describeSetupFailure(error: unknown): string {
  const name = error instanceof Error ? error.name : typeof error;
  const code = (error as { code?: unknown } | null)?.code;
  const raw = error instanceof Error ? error.message : String(error);
  const message = raw
    .replace(/\b(?:Bearer|Basic)\s+\S+/gi, "[redacted]")
    .replace(/\b(?:sk|pk|rk|AIza|ghp|gho|xox[a-z])[-_A-Za-z0-9]{12,}/g, "[redacted]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
  return `${name}${typeof code === "string" ? ` [${code}]` : ""}: ${message}`;
}

export const isCapReached = (error: unknown) =>
  error instanceof Error &&
  ((error as { code?: unknown }).code === "SCHEDULE_GUARD_ENABLED_CAP_REACHED" ||
    error.message.includes("enabled Bots schedules"));

export const BotsAgentSetupInputSchema = z
  .strictObject({
    requestId: id.describe("Keep this ID unchanged when retrying an uncertain setup."),
    title: z.string().trim().min(1).max(60),
    instructions: z.string().trim().min(1).max(16000),
    initialPrompt: z.string().trim().min(1).max(16000),
    provider: z.string().trim().min(1).optional(),
    // A Bot owns its own conversation and Activity. The creator gets no finish message
    // unless it explicitly asks for one, so a background Bot never writes into the
    // parent's chat.
    notifyOnFinish: z.boolean().default(false),
    labels: z.record(z.string(), z.string()).optional(),
    settings: z
      .strictObject({
        modeId: z.string().min(1).optional(),
        thinkingOptionId: z.string().min(1).optional(),
        features: z.record(z.string(), z.unknown()).optional(),
      })
      .optional(),
    alwaysOn: z
      .boolean()
      .default(true)
      .describe(
        "Default true: without a schedule the bot gets an hourly always-on schedule. Set false to opt out.",
      ),
    schedule: z
      .strictObject({
        cron: z.string().trim().min(1),
        timezone: z.string().trim().min(1).optional(),
        prompt: z.string().trim().min(1).max(16000),
        maxRuns: z.number().int().positive().optional(),
        expiresAt: z.iso.datetime().optional(),
      })
      .optional(),
  })
  .superRefine((input, context) => {
    if (!input.schedule) return;
    try {
      validateScheduleCadence({
        type: "cron",
        expression: input.schedule.cron,
        timezone: input.schedule.timezone,
      });
    } catch {
      context.addIssue({
        code: "custom",
        path: ["schedule"],
        message: "SONG_AGENT_SCHEDULE_INVALID",
      });
    }
  });
export type BotsAgentSetupInput = z.infer<typeof BotsAgentSetupInputSchema>;

export const BotsAgentSetupReceiptSchema = z.strictObject({
  version: z.literal(1),
  key: z.string().regex(/^[a-f0-9]{64}$/),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  callerAgentId: id,
  descriptor: SongAgentDescriptorSchema,
  state: z.enum(["preparing", "created", "started", "needs_attention"]),
  agentId: id.optional(),
  workspaceId: z.string().min(1).optional(),
  scheduleId: z.string().min(1).optional(),
  /** How the always-on schedule was settled: absent on receipts from earlier builds. */
  alwaysOn: z.enum(["default", "custom", "opted-out", "cap-reached", "unavailable"]).optional(),
  // Widened from the previous literal(true) so a receipt written by an earlier build of this
  // branch still parses. New resumes record the durable phase below instead.
  initialPromptStarted: z.boolean().optional(),
  /**
   * Last post-create step persisted inside the creation callback. Only `created` and
   * `enrolled` prove the first prompt was never attempted; `published` (and a legacy receipt
   * with no phase) can mean the prompt was dispatched and is unknown, so it is replay-only.
   */
  postCreate: z.enum(["created", "enrolled", "published"]).optional(),
  diagnostic: z.string().optional(),
});
export type BotsAgentSetupReceipt = z.infer<typeof BotsAgentSetupReceiptSchema>;
type ResumableReceipt = BotsAgentSetupReceipt & {
  agentId: string;
  workspaceId: string;
  postCreate: "created" | "enrolled";
};
export interface BotsAgentSetupPersistence {
  load(key: string): Promise<unknown | null>;
  save(key: string, receipt: BotsAgentSetupReceipt): Promise<void>;
}
export interface BotsAgentSetupPorts {
  /** Current full-owner agent and workspace authority, rechecked after awaits. */
  authorize(targetAgentId?: string): Promise<boolean>;
  /**
   * Owner runtime authority. Provisioning must not claim, provision or launch while the
   * runtime is paused, unavailable or durably unknown. Throws SONG_RUNTIME_PAUSED or
   * SONG_RUNTIME_UNAVAILABLE, which callers see unchanged.
   */
  assertRuntimeReady(): Promise<void>;
  launch(
    input: BotsAgentSetupInput,
    descriptor: SongAgentDescriptor,
    onCreated: (target: { agentId: string; workspaceId: string }) => Promise<void>,
  ): Promise<void>;
  enroll(target: { agentId: string; workspaceId: string }, dotId: string): Promise<void>;
  publish(agentId: string, descriptor: SongAgentDescriptor): Promise<void>;
  schedule?(
    agentId: string,
    input: NonNullable<BotsAgentSetupInput["schedule"]>,
    name: string,
  ): Promise<string>;
}

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const isSetupStop = (error: unknown) =>
  error instanceof Error &&
  (error.message === "SONG_AGENT_SETUP_DENIED" || error.message === "SONG_AGENT_SETUP_CANCELLED");
const isRuntimeStop = (error: unknown) =>
  error instanceof Error &&
  (error.message === "SONG_RUNTIME_PAUSED" || error.message === "SONG_RUNTIME_UNAVAILABLE");
const isResumable = (receipt: BotsAgentSetupReceipt): receipt is ResumableReceipt =>
  receipt.state === "needs_attention" &&
  !!receipt.agentId &&
  !!receipt.workspaceId &&
  (receipt.postCreate === "created" || receipt.postCreate === "enrolled");
const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  return value;
};

/** Setup receipts only. Execution and recovery remain with canonical Amble agents and schedules. */
export class BotsAgentSetupService {
  private readonly tails = new Map<string, Promise<unknown>>();
  constructor(
    private readonly persistence: BotsAgentSetupPersistence,
    private readonly now = Date.now,
    /** Keeps the host's own evidence that setup gave this conversation its Bot identity. */
    private readonly recordPublished: (
      agentId: string,
      dotId: string,
    ) => Promise<void> = async () => undefined,
  ) {}

  async create(
    callerAgentId: string,
    raw: unknown,
    ports: BotsAgentSetupPorts,
    signal?: AbortSignal,
  ) {
    if (!(await ports.authorize())) throw new Error("SONG_AGENT_SETUP_DENIED");
    const parsed = BotsAgentSetupInputSchema.safeParse(raw);
    if (!parsed.success || !id.safeParse(callerAgentId).success)
      throw new Error("SONG_AGENT_SETUP_INVALID");
    const input = parsed.data;
    if (input.schedule && !ports.schedule) throw new Error("SONG_AGENT_SCHEDULE_UNAVAILABLE");
    const key = digest([callerAgentId, input.requestId]);
    const task = (this.tails.get(key) ?? Promise.resolve()).then(() =>
      this.createOnce(callerAgentId, key, input, ports, signal),
    );
    const tail = task.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(key, tail);
    try {
      return await task;
    } finally {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }

  private async createOnce(
    callerAgentId: string,
    key: string,
    input: BotsAgentSetupInput,
    ports: BotsAgentSetupPorts,
    signal?: AbortSignal,
  ) {
    const check = async (agentId?: string) => {
      if (signal?.aborted) throw new Error("SONG_AGENT_SETUP_CANCELLED");
      if (!(await ports.authorize(agentId))) throw new Error("SONG_AGENT_SETUP_DENIED");
      if (signal?.aborted) throw new Error("SONG_AGENT_SETUP_CANCELLED");
    };
    await check();
    // alwaysOn:true is the default, so it is left out to keep earlier receipts' digests valid.
    const hashed: Record<string, unknown> = { ...input };
    if (input.alwaysOn) delete hashed.alwaysOn;
    const hash = digest(canonical(hashed));
    const stored = await this.persistence.load(key);
    await check();
    if (stored !== null) {
      const parsed = BotsAgentSetupReceiptSchema.safeParse(stored);
      if (!parsed.success || parsed.data.key !== key || parsed.data.callerAgentId !== callerAgentId)
        throw new Error("SONG_AGENT_SETUP_UNAVAILABLE");
      const receipt = parsed.data;
      if (receipt.digest !== hash) throw new Error("SONG_AGENT_SETUP_CONFLICT");
      await check(receipt.agentId);
      // Only a phase saved inside the creation callback proves the first prompt was never
      // attempted. `published` and legacy receipts without a phase may already be running.
      if (isResumable(receipt)) return await this.resumeCreated(key, receipt, input, ports, check);
      // A crash or uncertain first send must never create another agent or replay work.
      return {
        ...receipt,
        recovered: true,
        ...(receipt.state === "preparing" ? { diagnostic: "SONG_AGENT_SETUP_UNCERTAIN" } : {}),
      };
    }
    // No durable claim, hidden workspace or agent may exist while the owner runtime is not
    // running. The runtime's own code (SONG_RUNTIME_PAUSED/UNAVAILABLE) reaches the caller.
    await ports.assertRuntimeReady();
    await check();
    let receipt: BotsAgentSetupReceipt = {
      version: 1,
      key,
      digest: hash,
      callerAgentId,
      state: "preparing",
      descriptor: {
        version: 1,
        dotId: `song-${key.slice(0, 48)}`,
        name: input.title,
        instructions: input.instructions,
        createdAt: this.now(),
      },
    };
    // Claim durably before calling the provider. An unknown outcome stays visible for recovery.
    await this.persistence.save(key, receipt);
    await check();
    try {
      await ports.launch(input, receipt.descriptor, async (target) => {
        receipt = { ...receipt, ...target, state: "created", postCreate: "created" };
        await this.persistence.save(key, receipt);
        await check(target.agentId);
        await ports.enroll(target, receipt.descriptor.dotId);
        await check(target.agentId);
        receipt = { ...receipt, postCreate: "enrolled" };
        await this.persistence.save(key, receipt);
        await ports.publish(target.agentId, receipt.descriptor);
        await this.recordPublished(target.agentId, receipt.descriptor.dotId);
        await check(target.agentId);
        receipt = { ...receipt, postCreate: "published" };
        await this.persistence.save(key, receipt);
      });
      if (!receipt.agentId || !receipt.workspaceId) throw new Error("SONG_AGENT_SETUP_UNCERTAIN");
      const agentId = receipt.agentId;
      await check(agentId);
      receipt = { ...receipt, state: "started", initialPromptStarted: true };
      await this.persistence.save(key, receipt);
      const settled = await this.settleSchedule(receipt, input, ports, check);
      if (settled !== receipt) {
        receipt = settled;
        await this.persistence.save(key, receipt);
      }
      await check(agentId);
      return { ...receipt, recovered: false };
    } catch (error) {
      receipt = { ...receipt, state: "needs_attention", diagnostic: "SONG_AGENT_SETUP_INCOMPLETE" };
      await this.persistence.save(key, receipt);
      await check(receipt.agentId);
      // Returned for diagnosis only; it is not persisted, so older builds still parse the receipt.
      return { ...receipt, recovered: false, failure: describeSetupFailure(error) };
    }
  }

  /**
   * Create the caller's schedule, or the always-on default when none was given and the caller
   * did not opt out. Only the default degrades (cap reached, no scheduler) to a receipt note;
   * an explicit schedule's failure still surfaces to the caller.
   */
  private async settleSchedule(
    receipt: BotsAgentSetupReceipt,
    input: BotsAgentSetupInput,
    ports: BotsAgentSetupPorts,
    check: (agentId?: string) => Promise<void>,
  ): Promise<BotsAgentSetupReceipt> {
    const agentId = receipt.agentId!;
    if (!input.schedule && !input.alwaysOn) return { ...receipt, alwaysOn: "opted-out" };
    if (!ports.schedule) {
      return input.schedule
        ? receipt
        : { ...receipt, alwaysOn: "unavailable", diagnostic: "SONG_AGENT_ALWAYS_ON_UNAVAILABLE" };
    }
    const schedule = input.schedule ?? defaultAlwaysOnSchedule(receipt.descriptor.dotId);
    await check(agentId);
    try {
      const scheduleId = await ports.schedule(
        agentId,
        schedule,
        `Bots: ${receipt.descriptor.name}`,
      );
      return { ...receipt, scheduleId, alwaysOn: input.schedule ? "custom" : "default" };
    } catch (error) {
      if (input.schedule || !isCapReached(error)) throw error;
      return {
        ...receipt,
        alwaysOn: "cap-reached",
        diagnostic: "SONG_AGENT_ALWAYS_ON_CAP_REACHED",
      };
    }
  }

  /**
   * Resume a proven-incomplete agent's remaining post-creation steps: enrollment (unless the
   * receipt already records it), publishing, then the requested schedule. The phase was saved
   * inside the original creation callback, so the first prompt was never attempted and is not
   * replayed. No second agent is created for one requestId.
   */
  private async resumeCreated(
    key: string,
    receipt: ResumableReceipt,
    input: BotsAgentSetupInput,
    ports: BotsAgentSetupPorts,
    check: (agentId?: string) => Promise<void>,
  ) {
    // A paused or unavailable runtime must surface its own code before enrollment writes.
    await ports.assertRuntimeReady();
    const target = { agentId: receipt.agentId, workspaceId: receipt.workspaceId };
    let current: BotsAgentSetupReceipt = receipt;
    try {
      if (receipt.postCreate === "created") {
        await ports.enroll(target, current.descriptor.dotId);
        await check(target.agentId);
        current = { ...current, postCreate: "enrolled" };
        await this.persistence.save(key, current);
      }
      await check(target.agentId);
      await ports.publish(target.agentId, current.descriptor);
      await this.recordPublished(target.agentId, current.descriptor.dotId);
      await check(target.agentId);
      if (!current.scheduleId && !current.alwaysOn) {
        if (input.schedule && !ports.schedule) return { ...current, recovered: true };
        const settled = await this.settleSchedule(current, input, ports, check);
        if (settled !== current) {
          current = settled;
          await this.persistence.save(key, current);
        }
      }
    } catch (error) {
      // Denial, cancellation and runtime state stay precise; the receipt is already
      // retryable because no later phase was persisted.
      if (isSetupStop(error) || isRuntimeStop(error)) throw error;
      return { ...current, recovered: true };
    }
    // `published` means the post-create block returned, so a later call is replay-only.
    current = { ...current, postCreate: "published" };
    await this.persistence.save(key, current);
    const resumed: BotsAgentSetupReceipt = {
      ...current,
      state: "created",
      // Only the `created` phase proves the first prompt was never attempted.
      diagnostic:
        receipt.postCreate === "created"
          ? "SONG_AGENT_FIRST_TASK_NOT_STARTED"
          : "SONG_AGENT_SETUP_RESUMED",
    };
    await this.persistence.save(key, resumed);
    await check(target.agentId);
    // This call performed the remaining provisioning, so it is not a plain replay.
    return { ...resumed, recovered: false };
  }
}
