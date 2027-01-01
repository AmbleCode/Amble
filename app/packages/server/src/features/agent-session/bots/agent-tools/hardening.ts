import { randomUUID } from "node:crypto";
import path from "node:path";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { UploadedFileAttachment } from "@getpaseo/protocol/messages";
import {
  BotEscalationService,
  BotHandoffChain,
  BotHandoffError,
  BotHandoffService,
  COORDINATOR_DOT_PREFIX,
  DEFAULT_BOT_HANDOFF_MAX_CHAIN,
  parseBotHandoffMaxChain,
  parseBotHandoffMaxDepth,
  type BotHandoffAssignmentRef,
  type BotHandoffEnvelope,
  type BotHandoffPolicy,
  type NeedsInputRequest,
} from "../bot-escalation/index.js";
import type { BotHandoffGate } from "../handoff-rules/index.js";
import type { HandoffRecoveryDeliveryRequest } from "../handoff-recovery/service.js";
import {
  createCloudBackend,
  createHostBackend,
  createBotPlacementService,
  type BotComputeRuntimePort,
  type BotPlacementService,
} from "../bot-isolation/index.js";
import { ambleGatesOff } from "../../../safety/amble-permissions/index.js";
import { FileBotsRunAuditPersistence, BotsRunAuditService } from "../run-audit/index.js";
import { BotCallRequestService } from "../call-request/index.js";
import { writeUploadedFile } from "../../../../server/file-upload/index.js";

/** Default hops allowed in one handoff chain. `BOT_HANDOFF_MAX_DEPTH=0` turns handoff off. */
export const DEFAULT_BOT_HANDOFF_MAX_DEPTH = 1;
const DEFAULT_BOT_HANDOFF_MAX_PER_RUN = 3;
/** An unbound depth stamp (the addressed bot never ran) is dropped after this. */
const HANDOFF_DEPTH_TTL_MS = 30 * 60_000;
export const DEFAULT_ISOLATION_SWEEP_MS = 60_000;
export const DEFAULT_ISOLATION_IDLE_MS = 15 * 60_000;

export interface ChordsBotRecord {
  agentId: string;
  labels: Record<string, string>;
  archived?: boolean;
  title?: string | null;
}

/** Durable completion notice for one handoff; supplied by the host's finish subscriptions. */
export interface BotHandoffFinishNotice {
  /** The handoff prompt was accepted: start reporting the target's next finish. */
  accept(): void;
  /** The handoff prompt was refused: drop the notice. */
  reject(): Promise<void>;
}

export interface ChordsBotHardeningDeps {
  paseoHome: string;
  now?: () => number;
  env?: Readonly<Record<string, string | undefined>>;
  /**
   * `chordsBotsOnOwnComputer` (default true; absent or unreadable = true), read through
   * `createIsolationPreferenceReader`.
   */
  readIsolationPreference(): Promise<boolean | undefined>;
  /** Existing owner: `createBotWorkspace`. */
  provisionHostWorkspace(input: {
    botId: string;
    hostWorkspaceHint?: string;
  }): Promise<{ workspaceId: string }>;
  /** Local owner's current per-computer Web Access setting. */
  isWebAccessOn(): boolean;
  /** Cloud entitlement owner. Absent = no entitlement, so no implicit paid compute. */
  hasCloudEntitlement?(): Promise<boolean>;
  /** Real Fly/Docker adapters plug in here. Absent = no runtime, so bots stay on the host. */
  cloudRuntime?: BotComputeRuntimePort;
  /** Full-owner authority for the caller and optional target (`authorizeBotAgentSetup`). */
  authorize(callerAgentId: string, targetAgentId?: string): Promise<boolean>;
  listBots(): Promise<readonly ChordsBotRecord[]>;
  /** The owner-visible conversation for this bot, or null. Host-resolved, never model-supplied. */
  resolveConversation(
    agentId: string,
  ): Promise<{ conversationId: string; ownerVisible: boolean } | null>;
  /** Existing notification/Activity owner: a visible needs-input notice in the conversation. */
  raiseNeedsInput(request: NeedsInputRequest): Promise<void>;
  /** Id of the caller's current foreground turn (the "run"), or null when none. */
  currentRunId(agentId: string): string | null;
  /**
   * Bot ids a project Coordinator may hand work to, or null when the bot is not a Coordinator.
   * Absent: no Coordinator narrowing. A read failure refuses every target for a Coordinator.
   */
  coordinatorHandoffScope?(callerDotId: string): Promise<ReadonlySet<string> | null>;
  /**
   * The Owner's "Can hand work to" rule for this caller; null when nothing narrows it. Absent: no
   * rules. A failure refuses every target.
   */
  handoffGate?(callerAgentId: string): Promise<BotHandoffGate | null>;
  /**
   * The Coordinator id of an agent the host knows as a project Coordinator, or null. A Coordinator
   * started from the Bots screen has no Bots descriptor label, so the host reads its Bots document.
   */
  coordinatorDotId?(agentId: string): Promise<string | null>;
  /**
   * The Bot an unlabelled conversation belongs to, read from the Owner's Bots document, or null.
   * A Bot's chat started from the Bots screen can carry no Bots descriptor label. Room @Name
   * hand-offs already treat such a linked chat as the Bot's, so the allowlist must too; without
   * this the hand-off is always refused. A labelled agent keeps its label as the only identity.
   */
  botIdOfAgent?(agentId: string): Promise<string | null>;
  /**
   * A handoff was delivered. The host records it in a Coordinator's project tracker when one exists.
   * Never fails the handoff.
   */
  onHandoffDelivered?(input: {
    askerAgentId: string;
    targetAgentId: string;
    assignmentId: string;
    task: string;
  }): Promise<unknown>;
  /**
   * Host ledger events for the Owner's handoff recovery view. Absent: no ledger is kept. A
   * failure here never fails the handoff itself.
   */
  handoffLedger?: {
    delivered(input: {
      assignmentId: string;
      targetAgentId: string;
      envelope: BotHandoffEnvelope;
      reused: boolean;
    }): Promise<void>;
    failed(input: {
      assignmentId: string;
      targetAgentId: string;
      envelope: BotHandoffEnvelope;
    }): Promise<void>;
  };
  /** Existing agent-send path (`sendPromptToAgent`). */
  sendPrompt(input: {
    askerAgentId: string;
    targetAgentId: string;
    prompt: string;
    /** Files already stored in the host upload store for this handoff. */
    attachments?: readonly UploadedFileAttachment[];
  }): Promise<void>;
  /**
   * Optional durable completion notice for a handoff. The host supplies it from the existing
   * finish-subscription owner, so the asking bot gets the target's result instead of polling.
   * Absent: handoffs still deliver, with no completion update.
   */
  subscribeFinish?(input: {
    callerAgentId: string;
    childAgentId: string;
  }): Promise<BotHandoffFinishNotice>;
  announce(conversationId: string, text: string): Promise<void>;
  /** Writes the call-request label on a Bot's conversation (`request_call`). Absent: no tool. */
  writeCallRequestLabel?(conversationId: string, value: string): Promise<void>;
  /** Rings the Owner's closed phone for the same request; absent: open apps only. */
  ringPhone?(input: {
    requestId: string;
    expiresAt: number;
    conversationId: string;
    agentId: string;
    botId: string;
    name: string;
  }): Promise<void>;
  /**
   * The Bot this computer enrolled a conversation as (the Bots runtime), or null. Absent: only a
   * Coordinator can ask to call.
   */
  enrolledDotId?(agentId: string): Promise<string | null>;
  /** The Bot this computer's own `create_bot` published on a conversation. */
  publishedDotId?(agentId: string): Promise<string | null>;
  /** An informational notice in a Bot's conversation. Absent: `announce` is used. */
  notice?(conversationId: string, text: string): Promise<void>;
  log(entry: Record<string, unknown>, message: string): void;
}

export interface ChordsBotHardening {
  audit: BotsRunAuditService;
  placement: BotPlacementService;
  escalation: BotEscalationService;
  handoff: BotHandoffService;
  /** A Bot's request to call the Owner on an open phone; absent without a label writer. */
  callRequest?: BotCallRequestService;
  /**
   * The same hand-off, for a reply that has already finished (an `@Name, ...` line, ADR-0186).
   * `runId` is the run that wrote the reply: the run cap and the depth stamp the target inherits
   * are read against it, exactly as for a tool call made inside that run. Nothing else differs.
   */
  handoffFromReply(
    callerAgentId: string,
    runId: string,
    request: { targetAgentId: string; task: string },
  ): ReturnType<BotHandoffService["handoff"]>;
  /** Bots the asker may still hand work to, excluding `currentTargetAgentId`. */
  handoffTargets(
    askerAgentId: string,
    currentTargetAgentId: string,
  ): Promise<Array<{ agentId: string; botId: string | null; name: string }>>;
  /**
   * Owner recovery delivery. Uses the same allowlist, Coordinator scope, authorization, depth and
   * exchange cap as `handoff`; the caller is the Owner, never the model, and the request is
   * checked here. Never calls the model-facing handoff service or the automatic ledger hook.
   */
  recoverHandoff(input: HandoffRecoveryDeliveryRequest): Promise<void>;
  /** Starts the idle-suspend sweep and reconciles survivors. Returns its disposer. */
  /** Host reports a bot's current run; binds or retires its handoff depth stamp. */
  noteRun(agentId: string, runId: string): void;
  /**
   * Workspace to launch a bot in. Prefers an isolated computer; when that placement cannot take
   * a launch (no workspace), it is stopped and the host workspace is used.
   */
  provisionLaunchWorkspace(botId: string, hint: string): Promise<{ workspaceId: string }>;
  startIsolationSweeper(options?: { intervalMs?: number; idleMs?: number }): () => void;
  /** Entitlement/Web Access/session authority ended: stops isolated cloud bots, even busy ones. */
  revokeCloud(): Promise<readonly string[]>;
}

const NO_RUNTIME: BotComputeRuntimePort = {
  async ensure() {
    return { ok: false, reason: "NO_RUNTIME", detail: "No compute runtime adapter is installed" };
  },
  async stop() {},
  async reset() {
    return { ok: false, reason: "NO_RUNTIME" };
  },
  async list() {
    return [];
  },
};

function formatHandoffPrompt(envelope: BotHandoffEnvelope): string {
  const files = envelope.attachments ?? [];
  return [
    `Handoff from ${envelope.askerName ?? "another Bot"} (agent ${envelope.askerAgentId}, hop ${envelope.depth}).`,
    `Task: ${envelope.task}`,
    ...(envelope.constraints ? [`Constraints: ${envelope.constraints}`] : []),
    ...(envelope.expectedAnswerShape ? [`Answer as: ${envelope.expectedAnswerShape}`] : []),
    ...(files.length > 0
      ? [
          `Attachments: ${files.map((file) => file.fileName).join(", ")} (attached to this message).`,
        ]
      : []),
    "Reply in your own conversation. Ask the person if you are unsure.",
  ].join("\n");
}

/** Composes the four hardening modules from host-owned ports. No timers start until asked. */
export function createChordsBotHardening(deps: ChordsBotHardeningDeps): ChordsBotHardening {
  const now = deps.now ?? Date.now;
  const audit = new BotsRunAuditService(
    new FileBotsRunAuditPersistence(path.join(deps.paseoHome, "bot", "audit")),
  );

  const placement = createBotPlacementService({
    readIsolationPreference: deps.readIsolationPreference,
    isolatedBackends: [
      createCloudBackend(
        {
          hasCloudEntitlement: async () => (await deps.hasCloudEntitlement?.()) === true,
          isWebAccessOn: async () => {
            try {
              return deps.isWebAccessOn();
            } catch {
              return false;
            }
          },
          // Budget and admission live with the cloud owner; until a runtime adapter reports
          // capacity there is none to claim.
          hasCapacity: async () => deps.cloudRuntime !== undefined,
          isRevoked: async () => false,
        },
        deps.cloudRuntime ?? NO_RUNTIME,
      ),
    ],
    hostBackend: createHostBackend({ provision: deps.provisionHostWorkspace }),
    now,
    onHostFallback: ({ botId, fallbacks, hadIsolatedData }) => {
      deps.log(
        {
          code: "CHORDS_BOT_HOST_FALLBACK",
          botId,
          hadIsolatedData,
          reasons: fallbacks.map((entry) => entry.reason),
        },
        "Chords bot placed on the host although isolation is preferred",
      );
    },
  });

  const escalation = new BotEscalationService({
    authorize: (callerAgentId) => deps.authorize(callerAgentId),
    resolveTarget: (callerAgentId) => deps.resolveConversation(callerAgentId),
    raiseNeedsInput: async (request) => {
      await deps.raiseNeedsInput(request);
      return { escalationId: randomUUID() };
    },
    record: async (entry) => {
      deps.log({ code: "CHORDS_BOT_ESCALATION", ...entry }, "Chords bot escalation");
    },
    now,
  });

  const maxDepth = parseBotHandoffMaxDepth(
    (deps.env ?? process.env).BOT_HANDOFF_MAX_DEPTH,
    DEFAULT_BOT_HANDOFF_MAX_DEPTH,
  );
  /**
   * Host state only: nothing here comes from tool arguments. A stamp is written before delivery
   * and binds to the addressed bot's next run, so only that run sees the handoff depth.
   */
  const depthStamps = new Map<
    string,
    {
      depth: number;
      runId: string | null;
      expiresAt: number;
      /** The bot that handed this work over, and the root of the exchange it belongs to. */
      askerAgentId: string;
      rootAgentId: string;
    }
  >();
  const hopsByRun = new Map<string, number>();
  /** The run a finished reply belongs to, held only while its hand-off is being decided. */
  const replyRuns = new Map<string, string>();
  const replyChain = new Map<string, Promise<unknown>>();
  // The per-run caps above reset with every run, and a completion notice starts a new run for
  // the asker. This remembers the exchange across runs so two bots cannot keep each other busy.
  const chain = new BotHandoffChain({
    maxHops: parseBotHandoffMaxChain(
      (deps.env ?? process.env).BOT_HANDOFF_MAX_CHAIN,
      DEFAULT_BOT_HANDOFF_MAX_CHAIN,
    ),
    now,
  });
  const assignments = new Map<string, BotHandoffAssignmentRef>();
  const assignmentKey = (asker: string, target: string) => `${asker}->${target}`;

  /** The Bot a hand-off target agent stands for: its label, else the Bots document's link. */
  async function handoffTargetDotId(bot: ChordsBotRecord): Promise<string | null> {
    const labelled = readBotAgentDescriptor(bot.labels)?.dotId;
    if (labelled) return labelled;
    const linked = (await deps.botIdOfAgent?.(bot.agentId).catch(() => null)) ?? null;
    // A Coordinator is never a hand-off target, as it never was while its chat had no label.
    return linked && !linked.startsWith(COORDINATOR_DOT_PREFIX) ? linked : null;
  }
  async function allowedHandoffTargets(
    callerAgentId: string,
    bots: readonly ChordsBotRecord[],
    teammates: ReadonlySet<string> | null,
  ): Promise<Set<string>> {
    const allowed = new Set<string>();
    // The Owner's rule only narrows what follows.
    const gate = deps.handoffGate
      ? await deps.handoffGate(callerAgentId).catch(() => async () => false)
      : null;
    for (const bot of bots) {
      if (bot.archived || bot.agentId === callerAgentId) continue;
      if (gate && !(await gate(bot.agentId).catch(() => false))) continue;
      const targetDotId = await handoffTargetDotId(bot);
      if (!targetDotId || (teammates && !teammates.has(targetDotId))) continue;
      if (await deps.authorize(callerAgentId, bot.agentId)) allowed.add(bot.agentId);
    }
    return allowed;
  }

  /** Who the caller is and which Bots it may currently address, outside any one run. */
  async function scopedCaller(callerAgentId: string) {
    const bots = await deps.listBots();
    const caller = bots.find((bot) => bot.agentId === callerAgentId && !bot.archived);
    const callerDescriptor = caller ? readBotAgentDescriptor(caller.labels) : null;
    const callerDotId =
      callerDescriptor?.dotId ??
      (caller ? await deps.coordinatorDotId?.(callerAgentId).catch(() => null) : null);
    if (!caller || !callerDotId) return null;
    // A project Coordinator only delegates to its teammates. Fail closed if membership is unreadable.
    const teammates = deps.coordinatorHandoffScope
      ? await deps.coordinatorHandoffScope(callerDotId).catch(() => new Set<string>())
      : null;
    // Per-call allowlist: the Chords bots the owner currently authorizes this caller to address.
    const allowed = await allowedHandoffTargets(callerAgentId, bots, teammates);
    return { bots, caller, callerDotId, allowed };
  }

  async function deliverAttempt(
    targetAgentId: string,
    envelope: BotHandoffEnvelope,
    ref: BotHandoffAssignmentRef,
  ): Promise<BotHandoffAssignmentRef> {
    const attachments: UploadedFileAttachment[] = [];
    for (const attachment of envelope.attachments ?? []) {
      attachments.push(
        await writeUploadedFile({
          paseoHome: deps.paseoHome,
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          bytes: attachment.bytes,
          ...(attachment.mimeType.startsWith("image/") ? { role: "image" as const } : {}),
        }),
      );
    }
    const auditRunId = await audit.startRun({
      botId: targetAgentId,
      initiator: { kind: "handoff", sourceId: envelope.askerAgentId },
      action: "handoff.deliver",
    });
    // Stamp before delivery so the addressed bot cannot start its run and see depth 0.
    const previousStamp = depthStamps.get(targetAgentId);
    depthStamps.set(targetAgentId, {
      depth: envelope.depth,
      runId: null,
      expiresAt: now() + HANDOFF_DEPTH_TTL_MS,
      askerAgentId: envelope.askerAgentId,
      rootAgentId: envelope.rootAgentId,
    });
    // Register before the prompt so a fast finish is not missed. A notice failure is not a
    // delivery failure: the handoff still happened, and polling stays available.
    let finish: BotHandoffFinishNotice | undefined;
    try {
      finish = await deps.subscribeFinish?.({
        callerAgentId: envelope.askerAgentId,
        childAgentId: targetAgentId,
      });
    } catch (error) {
      deps.log(
        { code: "CHORDS_BOT_HANDOFF_NOTICE_FAILED" },
        `Handoff notice unavailable: ${String(error)}`,
      );
    }
    try {
      await deps.sendPrompt({
        askerAgentId: envelope.askerAgentId,
        targetAgentId,
        prompt: formatHandoffPrompt(envelope),
        ...(attachments.length > 0 ? { attachments } : {}),
      });
    } catch (error) {
      await finish?.reject().catch(() => undefined);
      if (previousStamp) depthStamps.set(targetAgentId, previousStamp);
      else depthStamps.delete(targetAgentId);
      await audit.failRun(auditRunId, error).catch(() => undefined);
      throw error;
    }
    finish?.accept();
    // The addressed bot's own conversation is the reply location; a follow-up reuses it.
    assignments.set(assignmentKey(envelope.askerAgentId, targetAgentId), ref);
    await deps
      .onHandoffDelivered?.({
        askerAgentId: envelope.askerAgentId,
        targetAgentId,
        assignmentId: ref.assignmentId,
        task: envelope.task,
      })
      .catch(() => undefined);
    return ref;
  }

  const handoff = new BotHandoffService({
    policy: (_callerAgentId, context): BotHandoffPolicy => ({
      allowedTargetAgentIds: context.allowedTargetAgentIds ?? new Set(),
      maxDepth,
      maxPerRun: DEFAULT_BOT_HANDOFF_MAX_PER_RUN,
    }),
    authorize: deps.authorize,
    unlimited: ambleGatesOff,
    async context(callerAgentId) {
      const scope = await scopedCaller(callerAgentId);
      if (!scope) return null;
      const { allowed } = scope;
      // A handoff always happens inside a run; without one there is nothing to count against.
      const runId = replyRuns.get(callerAgentId) ?? deps.currentRunId(callerAgentId);
      if (!runId) return null;
      let depth = 0;
      let askedByAgentId: string | undefined;
      let rootAgentId = callerAgentId;
      const stamp = depthStamps.get(callerAgentId);
      if (stamp && stamp.expiresAt > now() && (stamp.runId === null || stamp.runId === runId)) {
        stamp.runId = runId;
        depth = stamp.depth;
        askedByAgentId = stamp.askerAgentId;
        rootAgentId = stamp.rootAgentId;
      } else if (stamp) {
        depthStamps.delete(callerAgentId);
      }
      return {
        allowedTargetAgentIds: allowed,
        runId,
        depth,
        askedByAgentId,
        rootAgentId,
        handoffsInRun: hopsByRun.get(runId) ?? 0,
        originConversationId: callerAgentId,
      };
    },
    async askerName(callerAgentId) {
      const bots = await deps.listBots();
      return bots.find((bot) => bot.agentId === callerAgentId)?.title ?? null;
    },
    async findAssignment(asker, target) {
      return assignments.get(assignmentKey(asker, target)) ?? null;
    },
    async deliver(targetAgentId, envelope, reuse) {
      const ref: BotHandoffAssignmentRef = reuse ?? {
        assignmentId: `handoff-${randomUUID()}`,
        conversationId: targetAgentId,
      };
      try {
        const delivered = await deliverAttempt(targetAgentId, envelope, ref);
        await deps.handoffLedger
          ?.delivered({
            assignmentId: delivered.assignmentId,
            targetAgentId,
            envelope,
            reused: reuse !== null,
          })
          .catch((error) =>
            deps.log(
              { code: "CHORDS_BOT_HANDOFF_LEDGER_FAILED", error: String(error) },
              "Delivered handoff was not recorded",
            ),
          );
        return delivered;
      } catch (error) {
        await deps.handoffLedger
          ?.failed({ assignmentId: ref.assignmentId, targetAgentId, envelope })
          .catch((ledgerError) =>
            deps.log(
              { code: "CHORDS_BOT_HANDOFF_LEDGER_FAILED", error: String(ledgerError) },
              "Failed handoff was not recorded",
            ),
          );
        throw error;
      }
    },
    async recordHop(runId) {
      hopsByRun.set(runId, (hopsByRun.get(runId) ?? 0) + 1);
      if (hopsByRun.size > 500) {
        const oldest = hopsByRun.keys().next().value;
        if (oldest !== undefined) hopsByRun.delete(oldest);
      }
    },
    announce: deps.announce,
    chain,
  });

  /**
   * A call rings the Owner's phone under a Bot's name, and an agent created before the host-only
   * label filter may still carry a real Bot's descriptor, which the Owner's app can later enroll.
   * So a descriptor counts only when this computer both created and enrolled the conversation as
   * that Bot; a chat without one must be a Coordinator.
   */
  async function isHostBot(agentId: string): Promise<boolean> {
    const record = (await deps.listBots()).find((bot) => bot.agentId === agentId && !bot.archived);
    if (!record) return false;
    const labelled = readBotAgentDescriptor(record.labels)?.dotId;
    if (labelled)
      return (
        (await deps.enrolledDotId?.(agentId)) === labelled &&
        (await deps.publishedDotId?.(agentId)) === labelled
      );
    return !!(await deps.coordinatorDotId?.(agentId));
  }

  const writeCallRequestLabel = deps.writeCallRequestLabel;
  const ringPhone = deps.ringPhone;
  const callRequest = writeCallRequestLabel
    ? new BotCallRequestService({
        authorize: async (callerAgentId) =>
          (await deps.authorize(callerAgentId)) && (await isHostBot(callerAgentId)),
        resolveConversation: (agentId) => deps.resolveConversation(agentId),
        writeLabel: writeCallRequestLabel,
        ...(ringPhone
          ? {
              ring: async ({ requestId, expiresAt, conversationId, agentId }) => {
                // The phone shows the Bot's name and published id, both host-resolved.
                const record = (await deps.listBots()).find(
                  (bot) => bot.agentId === agentId && !bot.archived,
                );
                const published = record ? readBotAgentDescriptor(record.labels)?.dotId : null;
                await ringPhone({
                  requestId,
                  expiresAt,
                  conversationId,
                  agentId,
                  botId: published ?? agentId,
                  name: record?.title?.trim() || "A Bot",
                });
              },
            }
          : {}),
        notice: (conversationId, text) => (deps.notice ?? deps.announce)(conversationId, text),
        now,
      })
    : undefined;
  return {
    audit,
    placement,
    escalation,
    ...(callRequest ? { callRequest } : {}),
    handoff,
    async handoffFromReply(callerAgentId, runId, request) {
      // One reply at a time per Bot, so the bound run cannot be read by another call.
      const previous = replyChain.get(callerAgentId) ?? Promise.resolve();
      const result = previous
        .catch(() => undefined)
        .then(async () => {
          replyRuns.set(callerAgentId, runId);
          try {
            return await handoff.handoff(callerAgentId, request);
          } finally {
            replyRuns.delete(callerAgentId);
          }
        });
      replyChain.set(callerAgentId, result);
      void result
        .catch(() => undefined)
        .then(() => replyChain.get(callerAgentId) === result && replyChain.delete(callerAgentId));
      return result;
    },
    async handoffTargets(askerAgentId, currentTargetAgentId) {
      try {
        const scope = await scopedCaller(askerAgentId);
        if (!scope) return [];
        const targets: Array<{ agentId: string; botId: string | null; name: string }> = [];
        for (const bot of scope.bots) {
          if (!scope.allowed.has(bot.agentId) || bot.agentId === currentTargetAgentId) continue;
          const botId = await handoffTargetDotId(bot);
          if (!botId) continue;
          targets.push({
            agentId: bot.agentId,
            botId,
            name: bot.title?.trim() || "Bot",
          });
        }
        return targets;
      } catch {
        return [];
      }
    },
    async recoverHandoff(input) {
      const scope = await scopedCaller(input.askerAgentId);
      if (!scope) throw new BotHandoffError("BOT_HANDOFF_DENIED");
      if (maxDepth <= 0) throw new BotHandoffError("BOT_HANDOFF_DISABLED");
      if (input.targetAgentId === input.askerAgentId) throw new BotHandoffError("BOT_HANDOFF_SELF");
      if (!scope.allowed.has(input.targetAgentId))
        throw new BotHandoffError("BOT_HANDOFF_TARGET_NOT_ALLOWED");
      const unlimited = await ambleGatesOff(input.askerAgentId);
      if (!unlimited && input.depth > maxDepth)
        throw new BotHandoffError("BOT_HANDOFF_DEPTH_EXCEEDED");
      const admission = unlimited
        ? undefined
        : chain.admit(input.rootAgentId, input.targetAgentId, input.task, {
            allowDuplicate: true,
          });
      if (admission?.type === "refuse") throw new BotHandoffError(admission.code);
      const envelope: BotHandoffEnvelope = {
        askerAgentId: input.askerAgentId,
        askerName: input.askerName,
        runId: `owner-handoff-${input.handoffId}`.slice(0, 120),
        depth: input.depth,
        rootAgentId: input.rootAgentId,
        task: input.task,
        ...(input.constraints !== undefined ? { constraints: input.constraints } : {}),
        ...(input.expectedAnswerShape !== undefined
          ? { expectedAnswerShape: input.expectedAnswerShape }
          : {}),
      };
      const ref: BotHandoffAssignmentRef = {
        assignmentId: input.handoffId,
        conversationId: input.targetAgentId,
      };
      try {
        await deliverAttempt(input.targetAgentId, envelope, ref);
        if (input.previousTargetAgentId && input.previousTargetAgentId !== input.targetAgentId) {
          const previousKey = assignmentKey(input.askerAgentId, input.previousTargetAgentId);
          if (assignments.get(previousKey)?.assignmentId === input.handoffId)
            assignments.delete(previousKey);
        }
      } catch {
        admission?.release();
        await deps
          .announce(
            input.askerAgentId,
            "Handoff failed: the other bot could not be reached. Nothing was started.",
          )
          .catch(() => undefined);
        throw new BotHandoffError("BOT_HANDOFF_DELIVERY_FAILED");
      }
    },
    startIsolationSweeper(options) {
      const intervalMs = options?.intervalMs ?? DEFAULT_ISOLATION_SWEEP_MS;
      const idleMs = options?.idleMs ?? DEFAULT_ISOLATION_IDLE_MS;
      void placement.reconcile().catch(() => undefined);
      let sweeping = false;
      const timer = setInterval(() => {
        if (sweeping) return;
        sweeping = true;
        void placement
          .suspendIdle(idleMs)
          .catch(() => undefined)
          .finally(() => {
            sweeping = false;
          });
      }, intervalMs);
      (timer as unknown as { unref?: () => void }).unref?.();
      return () => clearInterval(timer);
    },
    revokeCloud: () => placement.revoke("amble-cloud"),
    noteRun(agentId, runId) {
      const stamp = depthStamps.get(agentId);
      if (!stamp) return;
      if (stamp.runId === null) stamp.runId = runId;
      else if (stamp.runId !== runId) depthStamps.delete(agentId);
    },
    async provisionLaunchWorkspace(botId, hint) {
      const result = await placement.ensure({ botId, hostWorkspaceHint: hint });
      if (!result.ok && result.code === "ISOLATED_UNAVAILABLE") {
        // Never quietly move a bot off the computer that holds its files.
        deps.log(
          { code: "ISOLATED_UNAVAILABLE", botId, detail: result.detail },
          "Isolated Chords bot computer unavailable",
        );
        throw new Error(
          "This Bot's own computer is not responding. Try again shortly, or turn off Bots on their own computer to use this computer instead.",
        );
      }
      if (result.ok && result.placement.workspaceId) {
        return { workspaceId: result.placement.workspaceId };
      }
      if (result.ok) {
        // Typed reason: the isolated computer has no launch path yet, so the host is used.
        deps.log({ code: "NO_LAUNCH_WORKSPACE", botId }, "Isolated Chords bot placed on the host");
        await placement.stop(botId, { force: true });
      }
      return deps.provisionHostWorkspace({ botId, hostWorkspaceHint: hint });
    },
  };
}
