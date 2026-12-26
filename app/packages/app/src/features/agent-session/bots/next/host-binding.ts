// What the new Bots layout hands the seams about the host it works with: which host, the agents
// and questions the app has loaded for it, the device's Bots order, and Amble's own Delete bot.
// The seams only read these; every answer and change still goes to the host, which checks it.
import type { Agent } from "@/stores/session-store";
import type { PendingPermission } from "@/types/shared";
import { boardEntries } from "../board-list-model";
import { resolveBotsSettingsServerId } from "../computer/resolve-computer";
import type { DotsData } from "../model";
import { projectCoordinatorId, projectSummary } from "../project-board/model";
import type { SeamAgent, SeamQuestion, SeamRequest, SeamRoom } from "../seams/host";

export interface FrameHostCandidate {
  serverId: string;
  online: boolean;
  /** The host keeps a Bots document (`botSync`), which Bots reads. */
  botsDocument: boolean;
}

/**
 * the host Bots reads from: the selected Bot's computer when it is reachable, else the
 * computer Bots settings would use, else the first reachable one that keeps a Bots document.
 * Null when none is reachable.
 */
export function chooseFrameHost(
  data: Pick<DotsData, "selectedDotId" | "dots" | "chats" | "runsOn">,
  hosts: readonly FrameHostCandidate[],
): string | null {
  const usable = hosts.filter((host) => host.online && host.botsDocument);
  if (!usable.length) return null;
  const preferred = resolveBotsSettingsServerId(
    data,
    null,
    usable.map((host) => ({ serverId: host.serverId, available: true })),
  );
  return usable.some((host) => host.serverId === preferred)
    ? preferred
    : (usable[0]?.serverId ?? null);
}

/**
 * The computer whose reports inbox Home shows. It stays on Bots' own computer while that one is
 * unreachable, so the inbox can say so; otherwise it is the computer the rest of Home reads.
 */
export function chooseReportsHost(
  data: Pick<DotsData, "selectedDotId" | "dots" | "chats" | "runsOn">,
  hosts: readonly Pick<FrameHostCandidate, "serverId" | "online">[],
  frameHostId: string | null,
): string | null {
  const own = resolveBotsSettingsServerId(
    data,
    null,
    hosts.map((host) => ({ serverId: host.serverId, available: host.online })),
  );
  return hosts.some((host) => host.serverId === own && !host.online) ? own : frameHostId;
}

/** The loaded agents in the seams' shape. Background agents are not a Bot's chats. */
export function seamAgentsOf(agents: ReadonlyMap<string, Agent>): SeamAgent[] {
  const found: SeamAgent[] = [];
  for (const agent of agents.values()) {
    if (agent.background) continue;
    const seen: SeamAgent = {
      id: agent.id,
      title: agent.title,
      running: agent.status === "running",
      updatedAt: agent.updatedAt.getTime(),
      lastMessage: null,
    };
    if (agent.requiresAttention) seen.unread = true;
    if (agent.status === "error") seen.failed = true;
    if (agent.status === "initializing" || agent.pendingPermissions?.length) seen.unsettled = true;
    found.push(seen);
  }
  return found;
}

interface QuestionInput {
  header?: unknown;
  question?: unknown;
  options?: unknown;
}

function questionsIn(input: Readonly<Record<string, unknown>> | undefined): QuestionInput[] {
  const questions = input?.questions;
  return Array.isArray(questions)
    ? questions.filter((entry): entry is QuestionInput => typeof entry === "object" && !!entry)
    : [];
}

/**
 * Where a typed answer goes: the header of the one question a request asks, when it offers no
 * choices. Several questions, or a question with choices, are answered in the chat.
 */
export function answerKeyOf(input: Readonly<Record<string, unknown>> | undefined): string | null {
  const questions = questionsIn(input);
  if (questions.length !== 1) return null;
  const [only] = questions;
  if (Array.isArray(only!.options) && only!.options.length > 0) return null;
  return typeof only!.header === "string" && only!.header ? only!.header : null;
}

/** The questions loaded agents wait on, from the host's own pending requests of kind `question`. */
export function seamQuestionsOf(
  pending: ReadonlyMap<string, PendingPermission>,
  agents: ReadonlyMap<string, Agent>,
): SeamQuestion[] {
  const found: SeamQuestion[] = [];
  for (const { agentId, request } of pending.values()) {
    if (request.kind !== "question") continue;
    const agent = agents.get(agentId);
    const first = questionsIn(request.input)[0];
    const text =
      (typeof first?.question === "string" && first.question) ||
      request.title ||
      request.description ||
      "";
    const answerKey = answerKeyOf(request.input);
    found.push({
      id: request.id,
      agentId,
      question: text,
      createdAt: (agent?.attentionTimestamp ?? agent?.updatedAt)?.getTime() ?? 0,
      ...(answerKey ? { answerKey } : {}),
      ...(request.input ? { input: request.input } : {}),
    });
  }
  return found;
}

/**
 * Every other pending permission of a loaded agent. Needs you lists these with a way to the chat;
 * they carry no input, so there is nothing here an answer could be built from.
 */
export function seamRequestsOf(
  pending: ReadonlyMap<string, PendingPermission>,
  agents: ReadonlyMap<string, Agent>,
): SeamRequest[] {
  return [...pending.values()].flatMap(({ agentId, request }) => {
    if (request.kind === "question") return [];
    const agent = agents.get(agentId);
    return [
      {
        id: request.id,
        agentId,
        summary: request.title || request.description || request.name,
        createdAt: (agent?.attentionTimestamp ?? agent?.updatedAt)?.getTime() ?? 0,
      },
    ];
  });
}

/**
 * The device's Bots order, first to last: the order a person dragged them into on this device,
 * then the Bots that sit in a project, in their saved order.
 */
export function deviceBotOrder(data: DotsData): string[] {
  const listed = boardEntries(data).flatMap((entry) => (entry.kind === "bot" ? [entry.id] : []));
  const seen = new Set(listed);
  return [...listed, ...data.dots.map((dot) => dot.id).filter((id) => !seen.has(id))];
}

/**
 * The device's projects as team chats: each project's Bots with its Coordinator first (once the
 * Coordinator exists), and the agent of the Coordinator's newest chat. Nothing is made here: a
 * project with no Coordinator yet is listed all the same, and opening it makes one.
 */
export function deviceRooms(data: DotsData): SeamRoom[] {
  return (data.projects ?? []).map((project) => {
    const coordinatorId = projectCoordinatorId(project.id);
    const hasCoordinator = data.dots.some((dot) => dot.id === coordinatorId);
    const newest = data.chats
      .filter((chat) => chat.dotId === coordinatorId)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    const members = projectSummary(data, project).members.map((dot) => dot.id);
    return {
      id: project.id,
      name: project.name.trim() || "Project",
      coordinatorId,
      botIds: [...(hasCoordinator ? [coordinatorId] : []), ...members],
      agentId: newest?.agentId ?? null,
      createdAt: newest?.createdAt ?? 0,
    };
  });
}
