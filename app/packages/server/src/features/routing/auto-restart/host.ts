import type { Logger } from "pino";
import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import {
  resolveLimitPolicy,
  waitsOnLimit,
  type HostLimitPolicy,
  type LimitPolicy,
} from "@getpaseo/protocol/limit-policy";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import {
  AutoRestartService,
  type AutoRestartAlert,
  type AutoRestartSchedules,
  type LimitPolicyChat,
} from "./service.js";
import type { ContinuationChildFacts } from "./schedule.js";
import { AutoRestartStore, type PendingRestart } from "./store.js";

interface ChatFacts {
  provider: string;
  labels?: Record<string, string>;
  workspaceId?: string | null;
}

/** The subset of a live or stored agent that names an unfinished child chat. */
interface ChildFacts {
  id: string;
  title?: string | null;
  labels?: Record<string, string>;
  internal?: boolean;
  archivedAt?: string | null;
  managedGoal?: { goal: { status: string } } | null;
}

export interface AutoRestartHostPorts {
  home: string;
  schedules: AutoRestartSchedules;
  agentManager: {
    getAgent(id: string): ChatFacts | null;
    listAgents(options?: { includeInternal?: boolean }): ChildFacts[];
    appendTimelineItem(
      agentId: string,
      item: { type: "notification"; level: "info" | "warning"; message: string },
    ): Promise<unknown>;
    /** One host-worded notification, filtered by the person's notification settings. */
    announceAttention?(
      agentId: string,
      reason: "finished" | "error",
      notice: { title: string; body: string },
    ): void;
  };
  agentStorage: {
    get(id: string): Promise<(ChatFacts & { archivedAt?: string | null }) | null>;
    listActive(options?: { includeArchived?: boolean }): Promise<readonly ChildFacts[]>;
  };
  routing: { chats: { has(agentId: string): boolean } };
  config: {
    get(): { autoRestart?: boolean; whenUsageRunsOut?: HostLimitPolicy };
    onFieldChange(path: string, listener: (value: unknown) => void): () => void;
  };
  logger: Pick<Logger, "warn">;
  now?: () => number;
  timeZone?: string;
}

export interface AutoRestartHost {
  service: AutoRestartService;
  dispose(): void;
}

/**
 * The policy someone chose for the chat: its own label, its workspace's, the label of the Bot that
 * started it, then the host default. The Bot is only a source of defaults; it grants nothing.
 */
function chosenLimitPolicy(ports: AutoRestartHostPorts, chat: LimitPolicyChat): LimitPolicy | null {
  const host = ports.config.get().whenUsageRunsOut;
  const parentId = getParentAgentIdFromLabels(chat.labels);
  const parent = parentId ? ports.agentManager.getAgent(parentId) : null;
  const bot = parent?.labels?.[BOT_AGENT_DESCRIPTOR_LABEL] ? parent.labels : null;
  return (
    resolveLimitPolicy({
      chat: chat.labels,
      workspace: chat.workspaceId ? host?.workspaces?.[chat.workspaceId] : undefined,
      bot,
      host: host?.default,
    })?.policy ?? null
  );
}

/** Whether the chat is still where it was when its accounts ran out, and still waits. */
async function stillApplies(
  ports: AutoRestartHostPorts,
  service: AutoRestartService,
  agentId: string,
  pending: PendingRestart,
): Promise<boolean> {
  const record = await ports.agentStorage.get(agentId);
  if (!record || record.archivedAt) return false;
  const chat = ports.agentManager.getAgent(agentId) ?? record;
  if (chat.provider !== pending.providerId) return false;
  const routed = ports.routing.chats.has(agentId);
  const automatic = chat.labels?.["amble.keys.autoFailover"] === "true";
  const policy = service.limitPolicy({
    labels: chat.labels ?? {},
    workspaceId: chat.workspaceId ?? null,
    switching: routed || automatic,
  });
  if (!waitsOnLimit(policy)) return false;
  if (pending.source === "same-account") return true;
  if (pending.source === "routing") return routed;
  return !routed && automatic;
}

/**
 * The parent's unfinished child chats, live state first then stored-only ones. Only what the
 * continuation attachment needs is read: id, title and managed-goal status. No labels or content.
 */
async function childrenOf(
  ports: AutoRestartHostPorts,
  parentAgentId: string,
): Promise<ContinuationChildFacts[]> {
  const facts = new Map<string, ContinuationChildFacts>();
  for (const child of ports.agentManager.listAgents()) {
    if (child.internal) continue;
    if (getParentAgentIdFromLabels(child.labels) !== parentAgentId) continue;
    facts.set(child.id, {
      agentId: child.id,
      title: child.title?.trim() || null,
      goalStatus: child.managedGoal?.goal.status ?? null,
    });
  }
  for (const record of await ports.agentStorage.listActive()) {
    if (record.internal || record.archivedAt || facts.has(record.id)) continue;
    if (getParentAgentIdFromLabels(record.labels) !== parentAgentId) continue;
    facts.set(record.id, {
      agentId: record.id,
      title: record.title?.trim() || null,
      goalStatus: record.managedGoal?.goal.status ?? null,
    });
  }
  return [...facts.values()];
}

/**
 * What a notification says. Fixed host wording: no chat title, message text or account name, so it
 * shows no more than the existing "needs attention" notifications do.
 */
export function describeAutoRestartAlert(alert: AutoRestartAlert): {
  reason: "finished" | "error";
  notice: { title: string; body: string };
} {
  switch (alert.kind) {
    case "waiting":
      return {
        reason: "error",
        notice: {
          title: "A chat is waiting for usage",
          body: `Amble will continue it at ${alert.when}.`,
        },
      };
    case "continued":
      return {
        reason: "finished",
        notice: {
          title: "A chat continued",
          body: "Usage returned and Amble sent the continuation.",
        },
      };
    case "not-sent":
      return {
        reason: "error",
        notice: {
          title: "A continuation was not sent",
          body: "Amble stopped before sending it. Open the chat to send it again.",
        },
      };
    case "stopped":
      return {
        reason: "error",
        notice: {
          title: "Auto Restart stopped",
          body: `A chat hit a limit after ${alert.attempts} continuations in a row. Send a message to continue.`,
        },
      };
  }
}

/** Compose Auto Restart from the host's owners. It starts no timer or listener of its own. */
export function createAutoRestart(ports: AutoRestartHostPorts): AutoRestartHost {
  const service: AutoRestartService = new AutoRestartService({
    store: new AutoRestartStore(ports.home, ports.now),
    schedules: ports.schedules,
    enabled: () => ports.config.get().autoRestart === true,
    limitPolicy: (chat) => chosenLimitPolicy(ports, chat),
    stillApplies: (agentId, pending) => stillApplies(ports, service, agentId, pending),
    children: (agentId) => childrenOf(ports, agentId),
    notify: (agentId, level, message) =>
      ports.agentManager.appendTimelineItem(agentId, { type: "notification", level, message }),
    alert: (agentId, alert) => {
      const { reason, notice } = describeAutoRestartAlert(alert);
      ports.agentManager.announceAttention?.(agentId, reason, notice);
    },
    logger: ports.logger,
    now: ports.now,
    timeZone: ports.timeZone,
  });
  const unsubscribe = ports.config.onFieldChange("autoRestart", (value) => {
    if (value === true) return;
    void service.cancelAll().catch((error: unknown) => {
      ports.logger.warn({ err: error }, "agent.auto_restart_disable_failed");
    });
  });
  return { service, dispose: unsubscribe };
}
