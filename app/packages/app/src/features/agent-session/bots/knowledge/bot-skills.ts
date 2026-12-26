// The skills one Bot has, read from the computers that hold its conversations. Skills belong to
// the Bot, but every read a computer offers is addressed through one conversation, so this asks
// through the Bot's own conversations and no one has to pick one. It only reads, and a computer
// decides each request exactly as it does anywhere else.
//
// Two kinds of skill are a Bot's own: installed skills the Owner switched on for it (put in front
// of its turns), and learned skills the Owner published from what it proposed. Approved drafts that
// are not in use yet are listed as such. Skills a provider loads by itself are not the Bot's.
import type {
  BotKnowledgeRequest,
  BotKnowledgeResult,
  BotLearningProposal,
} from "@getpaseo/protocol/bot-knowledge";
import type {
  BotLearningRequest,
  BotLearningResult,
  BotPublishedSkill,
} from "@getpaseo/protocol/bot-learning";
import type { DotChat } from "../model";
import { botsKnowledgeError } from "./model";

export interface BotSkillsPorts {
  supports(serverId: string): boolean;
  request(serverId: string, request: BotKnowledgeRequest): Promise<BotKnowledgeResult>;
  learning?: {
    supports(serverId: string): boolean;
    request(serverId: string, request: BotLearningRequest): Promise<BotLearningResult>;
  };
}

export interface BotSkill {
  key: string;
  serverId: string;
  name: string;
  /**
   * `on`: switched on for the Bot. `changed`: switched on, but its text changed, so it is left out.
   * `published`: a learned skill published for the Bot. `approved`: approved, not in use yet.
   */
  state: "on" | "changed" | "published" | "approved";
  /** It came from something the Bot proposed. */
  learned: boolean;
  projectId?: string;
  /** Words that offer it on a chat's first message. None: offered every turn. */
  triggers?: readonly string[];
}

export interface BotSkillsReading {
  skills: BotSkill[];
  /** The Bot has a conversation a computer holds. */
  started: boolean;
  /** Every computer asked refused every conversation: none of them has access. */
  refused: boolean;
  /** Computers whose skills could not be read, so the list may be short. */
  unread: string[];
}

/** One conversation per workspace is enough to see its project's skills. */
const WORKSPACES_PER_COMPUTER = 8;

/** The Bot's conversations to ask, newest first, grouped by the computer that holds them. */
export function botSkillSources(chats: readonly DotChat[], botId: string) {
  const computers = new Map<string, Map<string, string>>();
  for (const chat of chats.toReversed()) {
    if (chat.dotId !== botId || !chat.serverId || !chat.workspaceId || !chat.agentId) continue;
    const workspaces = computers.get(chat.serverId) ?? new Map<string, string>();
    computers.set(chat.serverId, workspaces);
    if (!workspaces.has(chat.workspaceId) && workspaces.size < WORKSPACES_PER_COMPUTER)
      workspaces.set(chat.workspaceId, chat.agentId);
  }
  return [...computers].map(([serverId, workspaces]) => ({
    serverId,
    agentIds: [...workspaces.values()],
  }));
}

type Grant = Extract<BotKnowledgeResult, { type: "skill-grants" }>["skills"][number];

interface ComputerReading {
  answered: boolean;
  failed: boolean;
  grants: Map<string, Grant>;
  proposals: Map<string, BotLearningProposal>;
  published: BotPublishedSkill[] | null;
}

const grantKey = (skill: { id: string; projectId?: string | null }) =>
  JSON.stringify([skill.projectId ?? null, skill.id]);

async function readSwitches(
  ports: BotSkillsPorts,
  serverId: string,
  agentId: string,
  into: ComputerReading,
): Promise<boolean> {
  try {
    const result = await ports.request(serverId, { action: "list_skill_grants", agentId });
    if (result.type !== "skill-grants") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    for (const skill of result.skills) {
      const key = grantKey(skill);
      if (skill.enabled && !into.grants.get(key)?.needsReview) into.grants.set(key, skill);
    }
    into.answered = true;
    return true;
  } catch (error) {
    // A conversation without access says nothing about the others.
    if (botsKnowledgeError(error) !== "BOT_KNOWLEDGE_DENIED") into.failed = true;
    return false;
  }
}

async function readLearned(
  ports: BotSkillsPorts,
  serverId: string,
  agentId: string,
  into: ComputerReading,
): Promise<void> {
  try {
    const result = await ports.request(serverId, { action: "snapshot", agentId });
    if (result.type !== "snapshot") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    for (const proposal of result.snapshot.proposals)
      if (proposal.kind === "skill" && proposal.decision === "approved")
        into.proposals.set(proposal.id, proposal);
    // Published skills are read only through a conversation that was given record access.
    if (into.published || !result.snapshot.binding || !ports.learning?.supports(serverId)) return;
    const status = await ports.learning.request(serverId, { action: "status", agentId });
    if (status.type === "status")
      into.published = status.skills.filter((skill) => !skill.withdrawn);
  } catch {
    into.failed = true;
  }
}

function skillsOf(serverId: string, reading: ComputerReading): BotSkill[] {
  const key = (value: string) => JSON.stringify([serverId, value]);
  const applied = new Set<string>();
  for (const proposal of reading.proposals.values())
    if (proposal.appliedSkill) applied.add(grantKey(proposal.appliedSkill));
  const installed = [...reading.grants].map(([id, grant]): BotSkill => {
    const skill: BotSkill = {
      key: key(id),
      serverId,
      name: grant.name || grant.id,
      state: grant.needsReview ? "changed" : "on",
      learned: applied.has(id),
    };
    if (grant.projectId) skill.projectId = grant.projectId;
    if (grant.triggers?.length) skill.triggers = grant.triggers;
    return skill;
  });
  const published = (reading.published ?? []).map(
    (skill): BotSkill => ({
      key: key(skill.id),
      serverId,
      name: skill.name,
      state: "published",
      learned: true,
    }),
  );
  const publishedFrom = new Set((reading.published ?? []).map((skill) => skill.proposalId));
  const waiting = [...reading.proposals.values()]
    .filter(
      (proposal) =>
        !publishedFrom.has(proposal.id) &&
        !(proposal.appliedSkill && reading.grants.has(grantKey(proposal.appliedSkill))),
    )
    .map(
      (proposal): BotSkill => ({
        key: key(proposal.id),
        serverId,
        name: proposal.title,
        state: "approved",
        learned: true,
      }),
    );
  return [...installed, ...published, ...waiting];
}

export async function readBotSkills(
  chats: readonly DotChat[],
  botId: string,
  ports: BotSkillsPorts,
): Promise<BotSkillsReading> {
  const sources = botSkillSources(chats, botId);
  const skills: BotSkill[] = [];
  const unread: string[] = [];
  let refused = 0;
  for (const { serverId, agentIds } of sources) {
    if (!ports.supports(serverId)) {
      unread.push(serverId);
      continue;
    }
    const reading: ComputerReading = {
      answered: false,
      failed: false,
      grants: new Map(),
      proposals: new Map(),
      published: null,
    };
    for (const agentId of agentIds)
      if (await readSwitches(ports, serverId, agentId, reading))
        await readLearned(ports, serverId, agentId, reading);
    if (reading.failed) unread.push(serverId);
    else if (!reading.answered) refused++;
    skills.push(...skillsOf(serverId, reading));
  }
  return {
    skills: skills.toSorted(
      (a, b) =>
        Number(a.state === "approved") - Number(b.state === "approved") ||
        a.name.localeCompare(b.name),
    ),
    started: sources.length > 0,
    refused: sources.length > 0 && refused === sources.length,
    unread,
  };
}
