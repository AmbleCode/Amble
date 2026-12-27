import { randomUUID } from "node:crypto";
import {
  SlackAgentConnectionConfigSchema,
  type SlackAgentConnectionConfig,
  type SlackAgentConnectionStatus,
} from "@getpaseo/protocol/slack-agent";
import {
  SlackStateStore,
  conversationKey,
  fingerprint,
  receiptKey,
  MAX_SLACK_RECEIPTS,
  MAX_SLACK_CONVERSATIONS,
  type SlackReceipt,
} from "./store.js";
import {
  SlackHostError,
  SlackInboundJobSchema,
  type SlackConversation,
  type SlackExecution,
  type SlackHostResult,
  type SlackHostTransport,
  type SlackInboundJob,
} from "./types.js";
import type { ChannelPromptBroker } from "../channel-prompts/index.js";
import type { SlackPromptApps } from "./prompt-apps.js";
import { isSlackStopCommand, slackJobIsAdmissible } from "./slack-control.js";
export function slackPollDelayMs(
  failures: number,
  baselineMs: number,
  random: () => number,
): number {
  // Baseline jitter keeps several hosts from polling the same broker in lockstep.
  const jittered = Math.max(250, Math.round(baselineMs * (0.8 + random() * 0.4)));
  if (failures <= 0) return jittered;
  // A failing broker is retried with bounded exponential backoff, never faster
  // than the baseline; a successful poll resets the count to zero.
  return Math.min(5 * 60_000, jittered * 2 ** Math.min(failures, 4));
}

/**
 * Minimum interval between broker polls when the owner did not set one. The broker
 * has no push or long-poll, so this is the cost floor for a connected host: three
 * seconds was about 864,000 Edge invocations a month for one connection (ADR 0190).
 */
const DEFAULT_POLL_INTERVAL_MS = 30_000;

export interface SlackAgentDependencies {
  directory: string;
  endpoint: string;
  transport: SlackHostTransport;
  execution: SlackExecution;
  pollIntervalMs?: number;
  /** Deterministic in tests; production uses Math.random for baseline jitter. */
  random?: () => number;
  maxConcurrentJobs?: number;
  onDiagnostic?: (code: string) => void;
  /**
   * In-chat one-time-code prompts through the owner's own Slack app (ADR-0197). Without it no
   * prompt is offered and the turn runs exactly as before.
   */
  prompts?: { broker: ChannelPromptBroker; apps: SlackPromptApps };
  /** Called once when a non-stop inbound Slack message job is admitted. Never blocks a reply. */
  onAdmittedMessage?(job: SlackInboundJob): void;
}
interface Active {
  /** Set for a direct-message conversation; see directScope. */
  scope?: string | undefined;
  connectionId: string;
  revision: string;
  jobId: string;
  threadKey: string;
  userId: string;
  /** True only for a message that starts a turn, never for a stop or steer control job. */
  targetable: boolean;
  controller: AbortController;
  conversation?: SlackConversation;
  phase: "preparing" | "dispatching" | "submitted" | "settled";
  /** Set when a host stop cut this turn short; the thread gets INTERRUPTED_TEXT. */
  interrupted?: boolean;
}
export const SLACK_STEERED_TEXT = "Updated the running request.";
export const SLACK_STEER_UNAVAILABLE_TEXT =
  "Could not redirect the running request. Stop it first or send it again when it finishes.";
export const SLACK_STEER_PENDING_PERMISSION_TEXT =
  "This request is waiting for approval. Review it in Amble; a Slack message does not approve it.";
export const SLACK_NO_RUNNING_REQUEST_TEXT = "There is no running request to redirect.";
/** Sent when a host stop had to cut a turn short, so the sender knows to ask again. */
export const SLACK_INTERRUPTED_TEXT =
  "Amble restarted before this finished, so the request was interrupted. Send it again.";
function redacted(connection: SlackAgentConnectionConfig): SlackAgentConnectionStatus {
  const { connectionToken: _token, ...status } = connection;
  return status;
}
/** Never post raw provider errors or complete transcripts. Sharing authority is checked separately. */
export function safeSlackText(text: string, limit = 3_000): string {
  return text
    .slice(0, limit)
    .replace(
      /(?:(?:xox[baprs]|xapp)-[A-Za-z0-9-]+|(?:sk-|ghp_|github_pat_)[A-Za-z0-9_-]+|Bearer\s+\S+)/gi,
      "[redacted]",
    )
    .replace(/\b[A-Za-z]:[\\/][^\s<>"']+/g, "[local path]")
    .replace(/(?:\/(?:Users|home|private|tmp|var|etc|mnt|opt|root)\/)[^\s<>"']+/g, "[local path]")
    .replace(/(?:api[_ -]?key|password|secret|token)\s*[:=]\s*\S+/gi, "[redacted]");
}
export function createSlackAgentService(deps: SlackAgentDependencies) {
  const store = new SlackStateStore(deps.directory);
  const lifetime = new AbortController();
  const active = new Map<string, Active>();
  const revoked = new Set<string>();
  const stopping = new Map<string, Promise<void>>();
  const turns = new Map<string, Promise<void>>();
  const pending = new Set<Promise<void>>();
  const runningIds = new Set<string>();
  const slots: Array<() => void> = [];
  let count = 0,
    started = false,
    disposed = false,
    draining = false,
    interrupting = false,
    pollFailures = 0,
    timer: ReturnType<typeof setTimeout> | undefined;
  let configurationTail: Promise<unknown> = Promise.resolve();
  const limit = Math.max(1, Math.min(4, deps.maxConcurrentJobs ?? 2));
  function serialized<T>(operation: () => Promise<T>): Promise<T> {
    const next = configurationTail.then(operation);
    configurationTail = next.catch(() => undefined);
    return next;
  }
  function assertActive(run: Active) {
    if (disposed || revoked.has(run.connectionId) || run.controller.signal.aborted)
      throw new SlackHostError("SLACK_GRANT_REVOKED");
  }
  async function allowed(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    conversation?: SlackConversation,
  ) {
    const current = (await store.load()).connections.find(
      (c) => c.connection.connectionId === connection.connectionId,
    );
    if (
      disposed ||
      revoked.has(connection.connectionId) ||
      !current ||
      current.revision !== revision ||
      !current.connection.enabled ||
      current.connection.installationId !== job.installationId ||
      current.connection.teamId !== job.teamId ||
      current.connection.userId !== job.userId ||
      !current.connection.channels.some(
        (c) =>
          c.channelId === job.channelId && (job.mode === "chat" || c.projectId === job.projectId),
      ) ||
      (job.mode === "chat"
        ? !current.connection.chatEnabled ||
          job.projectId !== null ||
          !deps.execution.supportsChat(current.connection.provider)
        : job.projectId === null)
    )
      return false;
    return deps.execution.authorize(current.connection, job, conversation);
  }
  async function bounded(operation: Promise<unknown>, code: string) {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        operation,
        new Promise<void>((resolve) => {
          timeout = setTimeout(() => {
            deps.onDiagnostic?.(code);
            resolve();
          }, 1000);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
  async function cancelMatching(id?: string) {
    const cancellations: Promise<void>[] = [];
    for (const run of active.values())
      if (!id || run.connectionId === id) {
        run.controller.abort();
        if (run.conversation)
          cancellations.push(
            deps.execution.cancel(run.conversation).catch(() => {
              deps.onDiagnostic?.("SLACK_CANCEL_FAILED");
            }),
          );
      }
    const saved = (await store.load()).receipts;
    const canceled = new Set<string>();
    for (const receipt of Object.values(saved))
      if (
        (!id || receipt.connectionId === id) &&
        receipt.conversation &&
        !canceled.has(receipt.conversation.agentId)
      ) {
        canceled.add(receipt.conversation.agentId);
        cancellations.push(
          deps.execution.cancel(receipt.conversation).catch(() => {
            deps.onDiagnostic?.("SLACK_CANCEL_FAILED");
          }),
        );
      }
    await bounded(Promise.all(cancellations), "SLACK_CANCEL_TIMEOUT");
  }
  async function list() {
    return (await store.load()).connections.map((c) => redacted(c.connection));
  }
  async function configure(input: unknown) {
    const connection = SlackAgentConnectionConfigSchema.parse(input);
    if (connection.endpoint !== deps.endpoint) throw new SlackHostError("SLACK_ENDPOINT_DENIED");
    if (connection.chatEnabled && !deps.execution.supportsChat(connection.provider))
      throw new SlackHostError("SLACK_CHAT_PROFILE_UNSUPPORTED");
    return serialized(async () => {
      if (disposed) throw new SlackHostError("SLACK_DISPOSED");
      const previous = (await store.load()).connections.find(
        (c) => c.connection.connectionId === connection.connectionId,
      );
      if (
        previous &&
        ["installationId", "teamId", "userId", "accountId"].some(
          (key) =>
            previous.connection[key as keyof SlackAgentConnectionConfig] !==
            connection[key as keyof SlackAgentConnectionConfig],
        )
      )
        throw new SlackHostError("SLACK_BINDING_IMMUTABLE");
      // Cloud verifies bot membership and rejects Slack Connect before host access changes.
      revoked.add(connection.connectionId);
      await store.update((state) => {
        const old = state.connections.find(
          (c) => c.connection.connectionId === connection.connectionId,
        );
        if (old) old.connection.enabled = false;
      });
      await cancelMatching(connection.connectionId);
      await deps.transport.configure(connection, lifetime.signal);
      if (disposed) throw new SlackHostError("SLACK_DISPOSED");
      await store.update((state) => {
        state.connections = state.connections.filter(
          (c) => c.connection.connectionId !== connection.connectionId,
        );
        if (state.connections.length >= 100) throw new SlackHostError("SLACK_CONNECTION_LIMIT");
        state.connections.push({ connection, revision: randomUUID() });
      });
      await cancelMatching(connection.connectionId);
      revoked.delete(connection.connectionId);
      // Owner or channels may have changed: reopen the prompt socket with the new allow-list.
      await deps.prompts?.apps.refresh(connection.connectionId).catch(() => undefined);
      return redacted(connection);
    });
  }
  async function remove(connectionId: string) {
    revoked.add(connectionId);
    for (const run of active.values())
      if (run.connectionId === connectionId) run.controller.abort();
    return serialized(async () => {
      const old = await store.update((state) => {
        const prior = state.connections.find((c) => c.connection.connectionId === connectionId);
        state.connections = state.connections.filter(
          (c) => c.connection.connectionId !== connectionId,
        );
        return prior;
      });
      await cancelMatching(connectionId);
      // Tokens are deleted and the socket closed with the connection.
      await deps.prompts?.apps.forget(connectionId).catch(() => undefined);
      if (old) {
        try {
          await deps.transport.revoke(old.connection, lifetime.signal);
        } catch {
          deps.onDiagnostic?.("SLACK_BROKER_REVOKE_PENDING");
        }
      }
      return { connectionId };
    });
  }
  async function emit(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    result: SlackHostResult,
    conversation?: SlackConversation,
    signal = lifetime.signal,
  ) {
    if (
      signal.aborted ||
      !(await allowed(connection, revision, job, conversation)) ||
      signal.aborted
    )
      return;
    const key = receiptKey(connection.connectionId, job.id);
    try {
      const outcome = await deps.transport.result(connection, result, signal);
      await store.update((state) => {
        const receipt = state.receipts[key];
        if (receipt) receipt.delivery = outcome.delivery;
      });
      if (outcome.delivery === "unknown") deps.onDiagnostic?.("SLACK_OUTPUT_DELIVERY_UNKNOWN");
      if (outcome.delivery === "denied") deps.onDiagnostic?.("SLACK_OUTPUT_DELIVERY_DENIED");
      if (outcome.delivery === "pending") deps.onDiagnostic?.("SLACK_OUTPUT_DELIVERY_PENDING");
    } catch (error) {
      await store.update((state) => {
        const receipt = state.receipts[key];
        if (receipt) receipt.delivery = "unknown";
      });
      deps.onDiagnostic?.("SLACK_OUTPUT_DELIVERY_UNKNOWN");
      throw error;
    }
  }
  /** Teammate presence and edit context are not part of what a job is, and are never saved. */
  function jobIdentity(job: SlackInboundJob): SlackInboundJob {
    return { ...job, teammates: undefined, edits: undefined };
  }
  /** A newer relay answers a direct message in the DM itself: the whole DM is one conversation. */
  async function directScope(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
  ): Promise<string | undefined> {
    if (
      job.mode !== "chat" ||
      !job.channelId.startsWith("D") ||
      !deps.transport.supports?.(connection, "dm-flat")
    )
      return undefined;
    const owner = (await deps.execution.conversationScope?.(connection, job)) ?? "";
    const { conversations } = await store.load();
    for (let generation = 0; ; generation += 1) {
      const scope = `dm:${owner}:${generation}`;
      const saved = conversations[threadKeyFor(connection.connectionId, revision, job, scope)];
      // A conversation the Owner deleted is not revived; the DM moves on to the next one.
      if (!saved || (await deps.execution.exists?.(saved)) !== false) return scope;
    }
  }
  function threadKeyFor(
    connectionId: string,
    revision: string,
    job: SlackInboundJob,
    scope: string | undefined,
  ): string {
    return conversationKey(connectionId, revision, scope ? { ...job, threadTs: scope } : job);
  }
  async function replayReceipt(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    identity: string,
    old: SlackReceipt,
    run: Active,
  ) {
    if (old.fingerprint !== fingerprint(jobIdentity(job)) || old.revision !== revision) {
      deps.onDiagnostic?.("SLACK_JOB_REPLAY_DENIED");
      return;
    }
    if (old.result) {
      await emit(connection, revision, job, old.result, old.conversation, run.controller.signal);
      return;
    }
    // A native create or prompt may have succeeded before its receipt reached disk.
    const result: SlackHostResult = {
      connectionId: connection.connectionId,
      jobId: job.id,
      status: "needs_input",
      text: "SLACK_OUTCOME_UNKNOWN: Open Amble to inspect this conversation before sending another request.",
      ...old.conversation,
    };
    await store.update((state) => {
      state.receipts[identity] = { ...old, result };
    });
    await emit(connection, revision, job, result, old.conversation, run.controller.signal);
  }
  /**
   * The single active Slack job on this thread. Authorization happened before this lookup; the
   * thread key already includes the connection owner and project, and the explicit userId check
   * keeps a lane from ever being shared across senders.
   */
  function activeThreadRun(
    connectionId: string,
    revision: string,
    threadKey: string,
    userId: string,
    submittedOnly: boolean,
    excludeJobId?: string,
  ): Active | undefined {
    for (const run of active.values())
      if (
        run.connectionId === connectionId &&
        run.revision === revision &&
        run.threadKey === threadKey &&
        run.userId === userId &&
        run.targetable &&
        run.jobId !== excludeJobId &&
        (!submittedOnly || run.phase === "submitted")
      )
        return run;
    return undefined;
  }
  async function stopRequest(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    identity: string,
    threadKey: string,
    run: Active,
    conversation?: SlackConversation,
    targetJobId?: string,
  ) {
    // A direct-message scope names a conversation, not a thread: the target must share it.
    const scope = run.scope;
    const target = targetJobId
      ? (await store.load()).receipts[receiptKey(connection.connectionId, targetJobId)]
      : undefined;
    const matches =
      !!targetJobId &&
      target &&
      target.revision === revision &&
      target.job.operation === "message" &&
      threadKeyFor(connection.connectionId, revision, target.job, scope) === threadKey;
    const targetRun = matches
      ? active.get(receiptKey(connection.connectionId, targetJobId!))
      : undefined;
    const stillRunning =
      matches && (!target.result || ["needs_input", "working"].includes(target.result.status));
    if (stillRunning && targetRun && targetRun.phase !== "submitted") targetRun.controller.abort();
    if (
      stillRunning &&
      target?.conversation &&
      (!targetRun || targetRun.phase === "submitted") &&
      (await allowed(connection, revision, job, target.conversation))
    ) {
      await deps.execution.cancel(target.conversation, targetJobId);
      targetRun?.controller.abort();
    }
    const result: SlackHostResult = {
      connectionId: connection.connectionId,
      jobId: job.id,
      status: "canceled",
      text: stillRunning
        ? "Stopped this Amble request."
        : "That Amble request is no longer running.",
    };
    await store.update((state) => {
      state.receipts[identity]!.phase = "settled";
      state.receipts[identity]!.result = result;
    });
    await emit(connection, revision, job, result, conversation, run.controller.signal);
  }
  async function steerRequest(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    identity: string,
    run: Active,
    targetRun: Active | undefined,
    conversation?: SlackConversation,
  ) {
    const settle = async (status: SlackHostResult["status"], text: string) => {
      const result: SlackHostResult = {
        connectionId: connection.connectionId,
        jobId: job.id,
        status,
        text,
        ...(targetRun?.conversation ?? conversation),
      };
      await store.update((state) => {
        state.receipts[identity]!.phase = "settled";
        state.receipts[identity]!.result = result;
      });
      await emit(
        connection,
        revision,
        job,
        result,
        targetRun?.conversation ?? conversation,
        run.controller.signal,
      );
    };
    if (
      !targetRun ||
      !targetRun.conversation ||
      targetRun.userId !== job.userId ||
      targetRun.phase !== "submitted" ||
      targetRun.controller.signal.aborted
    ) {
      await settle("needs_input", SLACK_NO_RUNNING_REQUEST_TEXT);
      return;
    }
    // Same sender authorization as every message, including live project/workspace checks.
    if (!(await allowed(connection, revision, job, targetRun.conversation))) {
      deps.onDiagnostic?.("SLACK_JOB_DENIED");
      return;
    }
    if (!deps.execution.steer) {
      await settle("needs_input", SLACK_STEER_UNAVAILABLE_TEXT);
      return;
    }
    const targetJobId = targetRun.jobId;
    const signal = AbortSignal.any([run.controller.signal, targetRun.controller.signal]);
    try {
      const outcome = await deps.execution.steer(
        connection,
        job,
        targetRun.conversation,
        targetJobId,
        signal,
        () => {
          assertActive(run);
          assertActive(targetRun);
        },
      );
      if (outcome === "steered") {
        await settle("completed", SLACK_STEERED_TEXT);
        return;
      }
      if (outcome === "pending_permission") {
        await settle("needs_input", SLACK_STEER_PENDING_PERMISSION_TEXT);
        return;
      }
      await settle(
        "needs_input",
        outcome === "inactive" ? SLACK_NO_RUNNING_REQUEST_TEXT : SLACK_STEER_UNAVAILABLE_TEXT,
      );
    } catch {
      if (run.controller.signal.aborted || targetRun.controller.signal.aborted) {
        deps.onDiagnostic?.("SLACK_GRANT_REVOKED");
        return;
      }
      await settle("needs_input", SLACK_STEER_UNAVAILABLE_TEXT);
    }
  }
  async function recoverInterrupted(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    identity: string,
    receipt: { conversation?: SlackConversation } | undefined,
  ) {
    deps.onDiagnostic?.("SLACK_TURN_INTERRUPTED");
    const result: SlackHostResult = {
      connectionId: connection.connectionId,
      jobId: job.id,
      status: "needs_input",
      text: SLACK_INTERRUPTED_TEXT,
      ...receipt?.conversation,
    };
    if (receipt)
      await store.update((state) => {
        state.receipts[identity]!.phase = "settled";
        state.receipts[identity]!.result = result;
      });
    try {
      await emit(connection, revision, job, result, receipt?.conversation);
    } catch {
      deps.onDiagnostic?.("SLACK_RESULT_RETRY_PENDING");
    }
  }
  async function recoverRequest(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    identity: string,
    run: Active,
    executionPending: boolean,
  ) {
    const receipt = (await store.load()).receipts[identity];
    if (run.interrupted && !disposed) {
      await recoverInterrupted(connection, revision, job, identity, receipt);
      return;
    }
    if (run.controller.signal.aborted) {
      deps.onDiagnostic?.("SLACK_GRANT_REVOKED");
      return;
    }
    if (receipt?.result) {
      deps.onDiagnostic?.("SLACK_OUTPUT_DELIVERY_UNKNOWN");
      return;
    }
    deps.onDiagnostic?.("SLACK_JOB_OUTCOME_UNKNOWN");
    if (executionPending && run.conversation) {
      try {
        await bounded(deps.execution.cancel(run.conversation, job.id), "SLACK_CANCEL_TIMEOUT");
      } catch {
        deps.onDiagnostic?.("SLACK_CANCEL_FAILED");
      }
    }
    if (!receipt) return;
    const result: SlackHostResult = {
      connectionId: connection.connectionId,
      jobId: job.id,
      status: "needs_input",
      text: "SLACK_OUTCOME_UNKNOWN: Open Amble to inspect this conversation before sending another request.",
      ...receipt.conversation,
    };
    await store.update((state) => {
      state.receipts[identity]!.result = result;
    });
    try {
      await emit(connection, revision, job, result, receipt.conversation, run.controller.signal);
    } catch {
      deps.onDiagnostic?.("SLACK_RESULT_RETRY_PENDING");
    }
  }
  function jobStartsTurn(job: SlackInboundJob): boolean {
    return job.operation === "message" && !isSlackStopCommand(job.text);
  }
  async function handleJobControl(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    identity: string,
    threadKey: string,
    run: Active,
    conversation: SlackConversation | undefined,
  ): Promise<boolean> {
    if (job.operation === "stop" || (job.operation === "message" && isSlackStopCommand(job.text))) {
      const targetJobId =
        job.operation === "stop"
          ? job.text
          : activeThreadRun(connection.connectionId, revision, threadKey, job.userId, false, job.id)
              ?.jobId;
      await stopRequest(
        connection,
        revision,
        job,
        identity,
        threadKey,
        run,
        conversation,
        targetJobId,
      );
      return true;
    }
    if (job.operation === "steer" || job.operation === "message") {
      const targetRun = activeThreadRun(
        connection.connectionId,
        revision,
        threadKey,
        job.userId,
        true,
        job.id,
      );
      if (job.operation === "steer" || targetRun) {
        run.targetable = false;
        await steerRequest(connection, revision, job, identity, run, targetRun, conversation);
        return true;
      }
    }
    return false;
  }
  async function replyAllowed(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    identity: string,
    conversation: SlackConversation,
    run: Active,
  ): Promise<boolean> {
    let shouldReply = true;
    if (deps.execution.shouldReply) {
      try {
        shouldReply =
          (await deps.execution.shouldReply(
            connection,
            job,
            conversation,
            run.controller.signal,
          )) === true;
      } catch {
        shouldReply = false;
      }
    }
    // Recheck live authority after the classifier or policy await before output or a run.
    assertActive(run);
    const stillAllowed = await allowed(connection, revision, job, conversation);
    if (!shouldReply) {
      run.phase = "settled";
      const result: SlackHostResult = {
        connectionId: connection.connectionId,
        jobId: job.id,
        status: "denied",
        text: "",
        ...conversation,
      };
      await store.update((state) => {
        state.receipts[identity]!.phase = "settled";
        state.receipts[identity]!.conversation = conversation;
        state.receipts[identity]!.result = result;
      });
      await emit(connection, revision, job, result, conversation, run.controller.signal);
      return false;
    }
    if (!stillAllowed) throw new SlackHostError("SLACK_RESOURCE_DENIED");
    return true;
  }
  async function openConversation(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    identity: string,
    threadKey: string,
    run: Active,
  ): Promise<SlackConversation> {
    if (Object.keys((await store.load()).conversations).length >= MAX_SLACK_CONVERSATIONS)
      throw new SlackHostError("SLACK_CONVERSATION_LIMIT");
    await store.update((state) => {
      state.receipts[identity]!.phase = "creating";
    });
    assertActive(run);
    if (!(await allowed(connection, revision, job)))
      throw new SlackHostError("SLACK_GRANT_REVOKED");
    const conversation = await deps.execution.create(
      connection,
      job,
      threadKey,
      run.controller.signal,
    );
    run.conversation = conversation;
    assertActive(run);
    if (!(await allowed(connection, revision, job, conversation)))
      throw new SlackHostError("SLACK_RESOURCE_DENIED");
    await store.update((state) => {
      state.conversations[threadKey] = conversation;
      state.receipts[identity]!.conversation = conversation;
    });
    return conversation;
  }
  async function workingResult(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
  ): Promise<SlackHostResult> {
    const botName = await deps.execution
      .replyBot?.(connection, job, conversation)
      .catch(() => undefined);
    return {
      connectionId: connection.connectionId,
      jobId: job.id,
      status: "working",
      text: "Working in Amble.",
      ...(botName ? { botName } : {}),
      ...conversation,
    };
  }
  /** `result` is what the receipt saves; `output` is what is posted. */
  function completedResult(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
    completed: Awaited<ReturnType<SlackExecution["run"]>>,
  ) {
    // A relay that posts under the Bot's name needs no name in the text; an older one does.
    const named = !!completed.botName && !!deps.transport.supports?.(connection, "bot-name");
    const result: SlackHostResult = {
      connectionId: connection.connectionId,
      jobId: job.id,
      status: completed.status,
      text: safeSlackText((named ? completed.plainText : undefined) ?? completed.text),
      ...conversation,
    };
    // The name is not saved with the receipt: the relay already holds it from the first post.
    const output = named ? { ...result, botName: completed.botName } : result;
    return { result, output };
  }
  async function process(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
    key: string,
    threadKey: string,
    scope?: string,
  ) {
    const run: Active = {
      scope,
      connectionId: connection.connectionId,
      revision,
      jobId: job.id,
      threadKey,
      userId: job.userId,
      targetable: jobStartsTurn(job),
      controller: new AbortController(),
      phase: "preparing",
    };
    active.set(key, run);
    const identity = receiptKey(connection.connectionId, job.id);
    let executionPending = false;
    try {
      if (interrupting) {
        // Queued behind a turn that was cut short: never started, so say so and stop.
        run.interrupted = true;
        run.controller.abort();
        throw new SlackHostError("SLACK_GRANT_REVOKED");
      }
      if (Date.parse(job.expiresAt) <= Date.now() || !(await allowed(connection, revision, job))) {
        deps.onDiagnostic?.("SLACK_JOB_DENIED");
        return;
      }
      const old = (await store.load()).receipts[identity];
      if (old) {
        await replayReceipt(connection, revision, job, identity, old, run);
        return;
      }
      assertActive(run);
      await store.update((state) => {
        if (Object.keys(state.receipts).length >= MAX_SLACK_RECEIPTS)
          throw new SlackHostError("SLACK_RECEIPT_LIMIT");
        state.receipts[identity] = {
          fingerprint: fingerprint(jobIdentity(job)),
          revision,
          job: { ...jobIdentity(job), text: "" },
          connectionId: connection.connectionId,
          phase: "admitted",
        };
      });
      let conversation = (await store.load()).conversations[threadKey];
      if (await handleJobControl(connection, revision, job, identity, threadKey, run, conversation))
        return;
      if (deps.onAdmittedMessage) {
        Promise.resolve(deps.onAdmittedMessage(job)).catch(() => undefined);
      }
      conversation ??= await openConversation(connection, revision, job, identity, threadKey, run);
      run.conversation = conversation;
      assertActive(run);
      if (!(await allowed(connection, revision, job, conversation)))
        throw new SlackHostError("SLACK_RESOURCE_DENIED");
      if (!(await replyAllowed(connection, revision, job, identity, conversation, run))) return;
      const working = await workingResult(connection, job, conversation);
      assertActive(run);
      await store.update((state) => {
        state.receipts[identity]!.conversation = conversation;
        state.receipts[identity]!.phase = "sending";
      });
      await emit(connection, revision, job, working, conversation, run.controller.signal);
      assertActive(run);
      executionPending = true;
      run.phase = "dispatching";
      // A prompt exists only inside this turn, for this author. Ending the turn, a stop or a
      // revoked connection cancels it.
      const surface = deps.prompts?.apps.surfaceFor(connection, job);
      const endPrompts =
        deps.prompts && surface
          ? deps.prompts.broker.beginTurn({
              agentId: conversation.agentId,
              platform: "slack",
              userId: job.userId,
              channelId: job.channelId,
              surface,
              signal: run.controller.signal,
              authorStillAllowed: () =>
                !disposed &&
                !revoked.has(connection.connectionId) &&
                !run.controller.signal.aborted,
            })
          : undefined;
      let completed: Awaited<ReturnType<typeof deps.execution.run>>;
      try {
        completed = await deps.execution.run(
          connection,
          job,
          conversation,
          run.controller.signal,
          () => assertActive(run),
          () => {
            run.phase = "submitted";
          },
          endPrompts && deps.prompts
            ? {
                requestApproval: (input) =>
                  deps.prompts!.broker.requestApproval({
                    agentId: conversation.agentId,
                    ...input,
                    signal: run.controller.signal,
                  }),
              }
            : undefined,
        );
      } finally {
        endPrompts?.();
      }
      executionPending = false;
      run.phase = "settled";
      const { result, output } = completedResult(connection, job, conversation, completed);
      await store.update((state) => {
        state.receipts[identity]!.phase = "settled";
        state.receipts[identity]!.result = result;
      });
      await emit(connection, revision, job, output, conversation, run.controller.signal);
    } catch {
      await recoverRequest(connection, revision, job, identity, run, executionPending);
    } finally {
      active.delete(key);
    }
  }
  async function acquire() {
    if (count >= limit) await new Promise<void>((resolve) => slots.push(resolve));
    else count++;
  }
  function release() {
    const next = slots.shift();
    if (next) next();
    else count--;
  }
  function accept(
    connection: SlackAgentConnectionConfig,
    revision: string,
    input: unknown,
    scope?: string,
  ): Promise<void> {
    const job = SlackInboundJobSchema.parse(input);
    if (!slackJobIsAdmissible(job)) return Promise.resolve();
    const id = receiptKey(connection.connectionId, job.id);
    const naturalStop = job.operation === "message" && isSlackStopCommand(job.text);
    const stopLike = job.operation === "stop" || naturalStop;
    const key = threadKeyFor(connection.connectionId, revision, job, scope);
    const steering =
      job.operation === "steer" ||
      (job.operation === "message" &&
        !naturalStop &&
        !!activeThreadRun(connection.connectionId, revision, key, job.userId, true, job.id));
    const immediate = stopLike || steering;
    const normalTurn = job.operation === "message" && !immediate;
    if (
      runningIds.has(id) ||
      disposed ||
      ((normalTurn || job.operation === "steer") && pending.size >= 40)
    )
      return Promise.resolve();
    runningIds.add(id);
    const previous = immediate ? Promise.resolve() : (turns.get(key) ?? Promise.resolve());
    const task = previous
      .catch(() => undefined)
      .then(async () => {
        if (normalTurn) {
          await stopping.get(key);
          await acquire();
        }
        try {
          return await process(connection, revision, job, id, key, scope);
        } finally {
          if (normalTurn) release();
        }
      });
    let tail: Promise<void> | undefined;
    if (stopLike) {
      tail = Promise.allSettled([turns.get(key) ?? Promise.resolve(), task]).then(() => undefined);
      turns.set(key, tail);
      stopping.set(key, task);
    } else if (!immediate) {
      tail = task;
      turns.set(key, tail);
    }
    pending.add(task);
    void task
      .finally(() => {
        pending.delete(task);
        runningIds.delete(id);
        if (stopping.get(key) === task) stopping.delete(key);
        if (tail && turns.get(key) === tail) turns.delete(key);
      })
      .catch(() => {
        deps.onDiagnostic?.("SLACK_JOB_FAILED");
      });
    return task;
  }
  function isStopJob(job: SlackInboundJob): boolean {
    return (
      job.operation === "stop" || (job.operation === "message" && isSlackStopCommand(job.text))
    );
  }
  async function refuseDuringDrain(connection: SlackAgentConnectionConfig, job: SlackInboundJob) {
    deps.onDiagnostic?.("SLACK_DRAIN_LEASED_MESSAGE");
    await deps.transport
      .result(
        connection,
        {
          connectionId: connection.connectionId,
          jobId: job.id,
          status: "canceled",
          text: SLACK_INTERRUPTED_TEXT,
        },
        lifetime.signal,
      )
      .catch(() => deps.onDiagnostic?.("SLACK_RESULT_FAILED"));
  }
  async function admitPolledJob(
    connection: SlackAgentConnectionConfig,
    revision: string,
    job: SlackInboundJob,
  ) {
    if (!slackJobIsAdmissible(job)) return;
    if (draining && !isStopJob(job)) {
      // The broker leased a message anyway. It cannot be given back, so say it was not run.
      void refuseDuringDrain(connection, job);
      return;
    }
    // Resolved one job at a time, so jobs still queue in the order they were polled.
    const scope = await directScope(connection, revision, job).catch(() => undefined);
    void accept(connection, revision, job, scope).catch(() => {
      deps.onDiagnostic?.("SLACK_JOB_INVALID");
    });
  }
  async function pollOnce() {
    if (disposed) return;
    // While draining, lease no new message: dropping a leased job would lose it, and unpolled
    // jobs stay with the broker for the next host. Stop requests are still polled (when the
    // transport can ask for stops only) so a Slack /stop reaches a turn that is finishing.
    if (draining && !deps.transport.pollStops) return;
    let failed = false;
    for (const grant of (await store.load()).connections) {
      if (disposed || !grant.connection.enabled || revoked.has(grant.connection.connectionId))
        continue;
      try {
        const jobs = draining
          ? await deps.transport.pollStops!(grant.connection, lifetime.signal)
          : await deps.transport.poll(grant.connection, lifetime.signal);
        if (jobs.length > 10) throw new SlackHostError("SLACK_POLL_BOUNDS");
        for (const job of jobs) await admitPolledJob(grant.connection, grant.revision, job);
      } catch (error) {
        if (error instanceof SlackHostError && error.code === "SLACK_BROKER_AUTH_DENIED") {
          deps.onDiagnostic?.("SLACK_BROKER_AUTH_DENIED");
          await remove(grant.connection.connectionId);
        } else if (!disposed) {
          failed = true;
          deps.onDiagnostic?.("SLACK_POLL_FAILED");
        }
      }
    }
    pollFailures = failed ? Math.min(pollFailures + 1, 5) : 0;
  }
  async function start() {
    if (disposed) throw new SlackHostError("SLACK_DISPOSED");
    if (started) return;
    started = true;
    void deps.prompts?.apps.start().catch(() => undefined);
    const tick = async () => {
      await pollOnce();
      if (!disposed) {
        timer = setTimeout(
          () => {
            void tick().catch(() => deps.onDiagnostic?.("SLACK_POLL_FAILED"));
          },
          slackPollDelayMs(
            pollFailures,
            deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
            deps.random ?? Math.random,
          ),
        );
        timer.unref?.();
      }
    };
    void tick().catch(() => deps.onDiagnostic?.("SLACK_STATE_INVALID"));
  }
  async function dispose() {
    if (disposed) return;
    disposed = true;
    lifetime.abort();
    deps.prompts?.apps.dispose();
    if (timer) clearTimeout(timer);
    await cancelMatching();
    await bounded(Promise.allSettled(pending), "SLACK_DISPOSE_TIMEOUT");
  }
  function beginDrain() {
    draining = true;
  }
  /**
   * Last resort of an orderly host stop, after `waitForIdle` gave up: cut running turns short
   * (the provider is asked to cancel; bounded) and start no queued ones. Each cut turn posts
   * SLACK_INTERRUPTED_TEXT to its thread. Returns the number of turns cut short.
   */
  async function interruptActive() {
    draining = true;
    interrupting = true;
    const cut = pending.size;
    const cancellations: Promise<void>[] = [];
    for (const run of active.values()) {
      run.interrupted = true;
      run.controller.abort();
      if (run.conversation)
        cancellations.push(
          deps.execution.cancel(run.conversation).catch(() => {
            deps.onDiagnostic?.("SLACK_CANCEL_FAILED");
          }),
        );
    }
    await bounded(Promise.all(cancellations), "SLACK_CANCEL_TIMEOUT");
    return cut;
  }
  function activeWork() {
    return { turns: pending.size, running: active.size };
  }
  /** Resolve true once no admitted work remains; false if `signal` aborts first. Never interrupts. */
  async function waitForIdle(options: {
    signal?: AbortSignal;
    warnEveryMs?: number;
    pollMs?: number;
    onWaiting?: (work: { turns: number; running: number }) => void;
  }) {
    const warnEvery = options.warnEveryMs ?? 30_000;
    let nextWarn = Date.now() + warnEvery;
    while (pending.size > 0) {
      if (options.signal?.aborted) return false;
      if (Date.now() >= nextWarn) {
        options.onWaiting?.(activeWork());
        nextWarn = Date.now() + warnEvery;
      }
      await Promise.race([
        Promise.allSettled(pending),
        new Promise<void>((resolve) => setTimeout(resolve, options.pollMs ?? 100)),
      ]);
    }
    return true;
  }
  /** Test/maintenance drain does not initiate work or invoke a provider. */
  async function drain() {
    await Promise.allSettled(pending);
  }
  return {
    list,
    configure,
    remove,
    /** Write-only owner Slack app tokens for in-chat prompts; `null` removes them. */
    setPromptApp: deps.prompts
      ? (connectionId: string, app: { botToken: string; appToken: string } | null) =>
          deps.prompts!.apps.set(connectionId, app)
      : undefined,
    promptAppStatus: deps.prompts ? () => deps.prompts!.apps.status() : undefined,
    start,
    dispose,
    pollOnce,
    drain,
    beginDrain,
    activeWork,
    waitForIdle,
    interruptActive,
  };
}
