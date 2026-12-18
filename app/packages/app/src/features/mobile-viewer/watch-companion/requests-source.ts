import type { BotOwnerApprovalRow } from "@getpaseo/protocol/bot-owner-approvals";
import type { DotsData } from "@/features/agent-session/bots/model";
import { redactWatchCommand } from "./command";
import type { WatchAskBlock, WatchAskKind } from "./contract";
import type { WatchTarget } from "./controller";

/** How one answer reaches the computer that asked. */
export type WatchAskRoute =
  | { type: "agent"; serverId: string; agentId: string; requestId: string }
  | { type: "owner"; serverId: string; approvalId: string };

/** One thing waiting on the person, as the phone knows it. */
export interface WatchAskSource {
  /** The same request across snapshots. */
  key: string;
  route: WatchAskRoute;
  /** Changes with the connection and project authority the request was read under. */
  identity: string;
  botKey?: string;
  botName: string;
  kind: WatchAskKind;
  title: string;
  summary: string;
  command?: string;
  commandTruncated?: boolean;
  commandRedacted?: boolean;
  computer: string;
  project?: string;
  askedAt: number;
  expiresAt?: number;
  allow: boolean;
  deny: boolean;
  blocked?: WatchAskBlock;
}

export interface WatchOwnerApprovals {
  serverId: string;
  identity: string;
  computer: string;
  rows: readonly BotOwnerApprovalRow[];
}

export interface WatchRequestsInput {
  data: DotsData | null;
  targets: readonly WatchTarget[];
  owners: readonly WatchOwnerApprovals[];
  now: number;
}

/** Never allowed from the wrist, even when the computer offers it once (owner, 2026-12-13). */
const SENSITIVE = new Set(["pay", "delete", "credential_change"]);

const ACTION_TITLES: Record<string, string> = {
  pay: "Make a payment",
  delete: "Delete something",
  credential_change: "Change a sign-in",
  send: "Send something",
  share: "Share something",
  post: "Post something",
};

const ACCESS_TITLES: Record<BotOwnerApprovalRow["kind"], string> = {
  grant_computer: "Use your computer",
  grant_space: "Open a Space",
  resume_runtime: "Resume its runtime",
};

const text = (value: string) => redactWatchCommand(value).text.trim();

/** Which Bot each agent or Bot id belongs to. */
function botsById(data: DotsData | null): Map<string, { key: string; name: string }> {
  const result = new Map<string, { key: string; name: string }>();
  if (!data) return result;
  for (const dot of data.dots) result.set(dot.id, { key: dot.id, name: dot.name });
  for (const chat of data.chats) {
    const bot = result.get(chat.dotId);
    if (bot && chat.agentId) result.set(chat.agentId, bot);
  }
  return result;
}

function ownerAsk(
  owner: WatchOwnerApprovals,
  row: BotOwnerApprovalRow,
  bot: { key: string; name: string } | undefined,
): WatchAskSource {
  // Only a held action lists answers. A host that lists none would read as "once" elsewhere;
  // on the wrist it is access, which can only be denied.
  const once = row.answers?.includes("once") === true;
  const action = once && row.actionKind !== undefined;
  let title = ACCESS_TITLES[row.kind];
  if (action) title = ACTION_TITLES[row.actionKind!] ?? "Use your computer";
  else if (row.actionKind) title = "Change its rules";
  let blocked: WatchAskBlock | undefined;
  if (!action) blocked = "lasting";
  else if (SENSITIVE.has(row.actionKind!)) blocked = "sensitive";
  const host = row.target?.host;
  return {
    key: JSON.stringify(["owner", owner.serverId, row.id]),
    route: { type: "owner", serverId: owner.serverId, approvalId: row.id },
    identity: owner.identity,
    ...(bot ? { botKey: bot.key } : {}),
    botName: bot?.name ?? "A Bot",
    kind: action ? "action" : "access",
    title,
    summary: text(host ? `${row.summary} (${host})` : row.summary),
    computer: owner.computer,
    askedAt: row.createdAt,
    expiresAt: row.expiresAt,
    allow: blocked === undefined,
    deny: true,
    ...(blocked ? { blocked } : {}),
  };
}

function chatAsk(target: WatchTarget, bot: { key: string; name: string }): WatchAskSource | null {
  const pending = target.pending;
  if (!pending) return null;
  const approval = pending.count === 1 ? target.approval : undefined;
  const base = {
    key: JSON.stringify(["agent", target.serverId, target.agentId, pending.requestId]),
    route: {
      type: "agent" as const,
      serverId: target.serverId,
      agentId: target.agentId,
      requestId: pending.requestId,
    },
    identity: target.identity,
    botKey: bot.key,
    botName: bot.name,
    computer: target.computer,
    project: target.project,
    askedAt: target.updatedAt,
  };
  if (approval) {
    return {
      ...base,
      kind: "command",
      title: approval.command ? "Run a command" : approval.title,
      summary: approval.detail,
      ...(approval.command ? { command: approval.command } : {}),
      ...(approval.commandTruncated ? { commandTruncated: true } : {}),
      ...(approval.commandRedacted ? { commandRedacted: true } : {}),
      allow: !approval.commandTruncated,
      deny: true,
      ...(approval.commandTruncated ? { blocked: "long" as const } : {}),
    };
  }
  const question = pending.count === 1 && pending.kind === "question";
  let title = question ? "Has a question" : "Needs a review";
  if (pending.count > 1) title = `${pending.count} requests`;
  return {
    ...base,
    kind: question ? "question" : "review",
    title,
    summary: text(pending.summary),
    allow: false,
    deny: false,
    blocked: question ? "question" : "review",
  };
}

/** Everything the Bots wait on: what their chats ask and what their computers hold for them. */
export function readWatchRequests(input: WatchRequestsInput): WatchAskSource[] {
  const bots = botsById(input.data);
  const asks: WatchAskSource[] = [];
  for (const owner of input.owners) {
    for (const row of owner.rows) {
      if (row.expiresAt <= input.now) continue;
      asks.push(ownerAsk(owner, row, row.targetBotId ? bots.get(row.targetBotId) : undefined));
    }
  }
  for (const target of input.targets) {
    const bot = bots.get(target.agentId);
    const ask = bot && chatAsk(target, bot);
    if (ask) asks.push(ask);
  }
  // What runs out soonest comes first, then the newest.
  const due = (ask: WatchAskSource) => ask.expiresAt ?? Number.MAX_SAFE_INTEGER;
  return asks.sort((a, b) => due(a) - due(b) || b.askedAt - a.askedAt);
}

/** How many computer-held requests each Bot has, for its row on the list. */
export function ownerWaitingByBot(asks: readonly WatchAskSource[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const ask of asks) {
    if (ask.route.type !== "owner" || !ask.botKey) continue;
    result.set(ask.botKey, (result.get(ask.botKey) ?? 0) + 1);
  }
  return result;
}
