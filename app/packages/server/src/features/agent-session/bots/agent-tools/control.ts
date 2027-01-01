import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import {
  OwnerApprovalError,
  type OwnerApprovalApplier,
  type OwnerApprovalService,
} from "../owner-approvals/index.js";
import { ComputerPolicySchema, type ComputerPolicy } from "../computer-policy/evaluator.js";
import { changeComputerPolicy } from "../computer-policy/change.js";

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

export interface ChordsRuntimeSnapshot {
  paused: boolean;
  revision: number;
  updatedAt: number;
}

/** Host-owned runtime control; the host builds the owner access, not the tool. */
export interface ChordsRuntimeControl {
  status(): Promise<ChordsRuntimeSnapshot>;
  setPaused(input: {
    paused: boolean;
    expectedRevision: number;
    requestId: string;
  }): Promise<ChordsRuntimeSnapshot>;
}

export interface ChordsComputerSnapshot {
  /** True when the grant is enabled and still matches the bot's current binding. */
  granted: boolean;
  /** Grant revision; 0 when the bot has never had one. */
  revision: number;
}

/** Host-owned computer grant control. Resolution of the bot's exact target stays in the host. */
export interface ChordsComputerControl {
  status(botAgentId: string): Promise<ChordsComputerSnapshot>;
  /** Immediate and narrowing. */
  revoke(botAgentId: string, expectedRevision: number): Promise<void>;
  /** Opens the bot's daemon-owned headless browser tab and grants it. Reached only via approval. */
  grantHostBrowser(botAgentId: string, expectedRevision: number): Promise<void>;
}

/** COMPAT(botComputerPolicy): added in 0.2.0. Host-owned per-bot computer rules. */
export interface ChordsComputerPolicyControl {
  read(botAgentId: string): Promise<ComputerPolicy | null>;
  write(
    botAgentId: string,
    policy: Omit<ComputerPolicy, "revision">,
    expectedRevision: number,
  ): Promise<ComputerPolicy>;
}

export interface ChordsControlPort {
  approvals: OwnerApprovalService;
  runtime: ChordsRuntimeControl;
  /** Absent when this host stores no computer rules; the policy tools are then not registered. */
  computerPolicy?: ChordsComputerPolicyControl;
  /** Absent when this host has no computer grants; the computer tools are then not registered. */
  computer?: ChordsComputerControl;
}

const RUNTIME_STAMP = "runtime-revision:";

/** Applier for an approved resume. The stamp fails the approval if the runtime changed. */
export function createResumeRuntimeApplier(runtime: ChordsRuntimeControl): OwnerApprovalApplier {
  return {
    currentStamp: async () => `${RUNTIME_STAMP}${(await runtime.status()).revision}`,
    apply: async (record) => {
      const revision = Number(record.stamp.slice(RUNTIME_STAMP.length));
      if (!Number.isSafeInteger(revision)) throw new Error("OWNER_APPROVAL_STALE");
      await runtime.setPaused({
        paused: false,
        expectedRevision: revision,
        requestId: `approval-${record.id}`,
      });
    },
  };
}

const GRANT_STAMP = "computer-grant-revision:";

/** Applier for an approved computer grant. Fails closed if the grant changed since preparing. */
export function createGrantComputerApplier(computer: ChordsComputerControl): OwnerApprovalApplier {
  return {
    currentStamp: async (record) => {
      if (!record.targetBotId) throw new Error("OWNER_APPROVAL_STALE");
      return `${GRANT_STAMP}${(await computer.status(record.targetBotId)).revision}`;
    },
    apply: async (record) => {
      const revision = Number(record.stamp.slice(GRANT_STAMP.length));
      if (!record.targetBotId || !Number.isSafeInteger(revision)) {
        throw new Error("OWNER_APPROVAL_STALE");
      }
      await computer.grantHostBrowser(record.targetBotId, revision);
    },
  };
}

const SetRuntimePausedInput = z.strictObject({
  paused: z
    .boolean()
    .describe(
      "true pauses Bots now. false prepares a resume, which waits for the owner while Amble permissions are on.",
    ),
});
const ApprovalStatusInput = z.strictObject({
  approvalId: z.string().min(1).max(120).describe("Returned by a tool that prepared a change."),
});

const BotTargetInput = z.strictObject({
  agentId: z.string().min(1).max(120).describe("A Bot's agentId from list_bot_assignments."),
});
const SetComputerGrantInput = BotTargetInput.extend({
  enabled: z
    .boolean()
    .describe(
      "false revokes the bot's computer use now. true prepares a grant, which waits for the owner while Amble permissions are on.",
    ),
});

const SetComputerPolicyInput = BotTargetInput.extend({
  expectedRevision: z
    .number()
    .int()
    .nonnegative()
    .describe("The revision from get_bot_computer_policy; 0 when the Bot has no rules yet."),
  policy: ComputerPolicySchema.omit({ revision: true }),
});

function failure(error: unknown): never {
  if (error instanceof OwnerApprovalError) throw new Error(error.code, { cause: error });
  throw error;
}

/**
 * Owner-agent tools for the Chords runtime (ADR-0108). `requireOwnerAgent` rejects a Chords bot
 * and any caller the host does not accept as an owner agent, so a bot cannot read or change its
 * own runtime. Widening changes are prepared here and applied only by a direct owner decision.
 */
export function registerChordsControlTools(input: {
  register: Register;
  control: ChordsControlPort;
  requireOwnerAgent(): Promise<string>;
  /** Resolves a live Chords bot the caller may manage, or throws. Used by the computer tools. */
  resolveBot(callerAgentId: string, agentId: string): Promise<{ name: string }>;
}) {
  const { register, control, requireOwnerAgent, resolveBot } = input;
  register(
    "get_bots_runtime",
    {
      title: "Read Bots runtime",
      description:
        "Read whether Bots are paused on this computer. While paused, every Bot turn, call, tool and scheduled run is refused with BOT_RUNTIME_PAUSED. Reading changes nothing. Not available to Bots.",
      inputSchema: z.strictObject({}),
    },
    async () => {
      await requireOwnerAgent();
      return { content: [], structuredContent: await control.runtime.status() };
    },
  );
  register(
    "set_bots_runtime_paused",
    {
      title: "Pause or prepare resume of Bots",
      description:
        "paused:true pauses Bots immediately and stops their active work. paused:false prepares a resume request and returns awaiting_owner_approval with an approvalId. With Amble permissions on, the owner must approve it in Bots settings each time, and it expires after 10 minutes. With them off it is approved at once. Poll nothing; check the outcome with get_bots_approval. Not available to Bots.",
      inputSchema: SetRuntimePausedInput,
    },
    async (raw) => {
      const parsed = SetRuntimePausedInput.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_CONTROL_INVALID");
      const callerId = await requireOwnerAgent();
      const current = await control.runtime.status();
      if (parsed.data.paused) {
        if (current.paused) return { content: [], structuredContent: { status: "already_paused" } };
        const next = await control.runtime.setPaused({
          paused: true,
          expectedRevision: current.revision,
          requestId: `agent-${randomUUID()}`,
        });
        return { content: [], structuredContent: { status: "paused", ...next } };
      }
      if (!current.paused) return { content: [], structuredContent: { status: "already_running" } };
      try {
        const record = await control.approvals.prepare({
          kind: "resume_runtime",
          targetBotId: null,
          preparedBy: callerId,
          summary: "Resume Bots",
          stamp: `${RUNTIME_STAMP}${current.revision}`,
        });
        return {
          content: [],
          structuredContent: {
            status: "awaiting_owner_approval",
            approvalId: record.id,
            expiresAt: record.expiresAt,
          },
        };
      } catch (error) {
        failure(error);
      }
    },
  );
  register(
    "get_bots_approval",
    {
      title: "Check a prepared Bots change",
      description:
        "Read the outcome of a change you prepared: pending, approved, declined, expired or stale. You can read only your own requests. This cannot approve or decline anything.",
      inputSchema: ApprovalStatusInput,
    },
    async (raw) => {
      const parsed = ApprovalStatusInput.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_CONTROL_INVALID");
      const callerId = await requireOwnerAgent();
      try {
        const status = await control.approvals.statusFor(parsed.data.approvalId, callerId);
        return {
          content: [],
          structuredContent: {
            approvalId: parsed.data.approvalId,
            outcome: status.outcome,
            expiresAt: status.record?.expiresAt ?? null,
          },
        };
      } catch (error) {
        failure(error);
      }
    },
  );
  const computer = control.computer;
  if (!computer) return;
  register(
    "get_bot_computer",
    {
      title: "Read a Bot's computer grant",
      description:
        "Read whether one Bot may use the Bots browser. Reading changes nothing. Not available to Bots, and a bot can never read or change its own grant.",
      inputSchema: BotTargetInput,
    },
    async (raw) => {
      const parsed = BotTargetInput.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_CONTROL_INVALID");
      const callerId = await requireOwnerAgent();
      await resolveBot(callerId, parsed.data.agentId);
      const status = await computer.status(parsed.data.agentId);
      return {
        content: [],
        structuredContent: { agentId: parsed.data.agentId, ...status },
      };
    },
  );
  register(
    "set_bot_computer_grant",
    {
      title: "Revoke or prepare a Bot's computer grant",
      description:
        "enabled:false revokes the bot's browser access immediately. enabled:true prepares a request and returns awaiting_owner_approval with an approvalId. With Amble permissions on, the owner must approve it in Bots settings each time, and it expires after 10 minutes. With them off it is approved at once. Check the outcome with get_bots_approval. Not available to Bots.",
      inputSchema: SetComputerGrantInput,
    },
    async (raw) => {
      const parsed = SetComputerGrantInput.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_CONTROL_INVALID");
      const callerId = await requireOwnerAgent();
      const { agentId, enabled } = parsed.data;
      const bot = await resolveBot(callerId, agentId);
      const current = await computer.status(agentId);
      if (!enabled) {
        if (!current.granted) return { content: [], structuredContent: { status: "not_granted" } };
        await computer.revoke(agentId, current.revision);
        return { content: [], structuredContent: { status: "revoked", agentId } };
      }
      if (current.granted) return { content: [], structuredContent: { status: "already_granted" } };
      try {
        const record = await control.approvals.prepare({
          kind: "grant_computer",
          targetBotId: agentId,
          preparedBy: callerId,
          summary: `Let ${bot.name} use the Bots browser`,
          stamp: `${GRANT_STAMP}${current.revision}`,
        });
        return {
          content: [],
          structuredContent: {
            status: "awaiting_owner_approval",
            approvalId: record.id,
            expiresAt: record.expiresAt,
          },
        };
      } catch (error) {
        failure(error);
      }
    },
  );
  const policyControl = control.computerPolicy;
  if (!policyControl) return;
  register(
    "get_bot_computer_policy",
    {
      title: "Read a Bot's computer rules",
      description:
        "Read the allow/deny rules, default and preview (dry-run) mode that limit one Bot's browser. No rules means the Bot's browser behaves as granted. Reading changes nothing. Not available to Bots.",
      inputSchema: BotTargetInput,
    },
    async (raw) => {
      const parsed = BotTargetInput.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_CONTROL_INVALID");
      const callerId = await requireOwnerAgent();
      await resolveBot(callerId, parsed.data.agentId);
      const policy = await policyControl.read(parsed.data.agentId);
      return {
        content: [],
        structuredContent: { agentId: parsed.data.agentId, policy },
      };
    },
  );
  register(
    "set_bot_computer_policy",
    {
      title: "Set a Bot's computer rules",
      description:
        "Replace a Bot's computer rules. Rules are ordered {effect, kinds, pattern}; deny wins over allow, and with defaultEffect omitted unmatched actions stay allowed. Patterns are hosts (example.com, *.example.com, example.com:8443, example.com/path/*) or * for everything. Only navigate and interact are enforced on the Bots browser today. Tightening (more deny rules, preview on) applies immediately; anything that loosens it prepares a request and returns awaiting_owner_approval. With Amble permissions on, the owner must approve it in Bots settings (10 minute expiry); with them off it is approved at once, so check get_bots_approval. Not available to Bots.",
      inputSchema: SetComputerPolicyInput,
    },
    async (raw) => {
      const parsed = SetComputerPolicyInput.safeParse(raw);
      if (!parsed.success) throw new Error("CHORDS_CONTROL_INVALID");
      const callerId = await requireOwnerAgent();
      const { agentId, expectedRevision, policy } = parsed.data;
      const bot = await resolveBot(callerId, agentId);
      try {
        const change = await changeComputerPolicy(
          {
            read: policyControl.read,
            write: policyControl.write,
            prepare: (record) => control.approvals.prepare(record),
          },
          {
            agentId,
            expectedRevision,
            policy,
            preparedBy: callerId,
            summary: `Loosen computer rules for ${bot.name}`,
          },
        );
        return { content: [], structuredContent: change };
      } catch (error) {
        failure(error);
      }
    },
  );
}
