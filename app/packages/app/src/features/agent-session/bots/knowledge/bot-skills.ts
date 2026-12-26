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
import { botsKnowledgeError, type BotsKnowledgeTarget } from "./model";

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
   * `pending`: proposed by the Bot, waiting on the Owner.
   */
  state: "on" | "changed" | "published" | "approved" | "pending";
  /** The conversation this skill is read and changed through. */
  target: BotsKnowledgeTarget;
  /** The installed skill, or the published one. */
  skillId?: string;
  /** A published skill, with the other published versions it is compared against. */
  published?: BotPublishedSkill;
  versions?: readonly BotPublishedSkill[];
  /** Set on a proposal, and on a published skill (the digest a removal must name). */
  proposalId?: string;
  digest?: string;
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
  /** Installed skills not switched on for the Bot: what "Add" offers. */
  available: BotSkillChoice[];
  /** The newest conversation of the first computer that refused, to offer it access. */
  refusedTarget?: BotsKnowledgeTarget;
  /** Computers whose skills could not be read, so the list may be short. */
  unread: string[];
}

export interface BotSkillChoice {
  key: string;
  serverId: string;
  name: string;
  skillId: string;
  projectId?: string;
  target: BotsKnowledgeTarget;
}

/** One conversation per workspace is enough to see its project's skills. */
const WORKSPACES_PER_COMPUTER = 8;

/** The Bot's conversations to ask, newest first, grouped by the computer that holds them. */
export function botSkillSources(chats: readonly DotChat[], botId: string) {
  const computers = new Map<string, Map<string, BotsKnowledgeTarget>>();
  for (const chat of chats.toReversed()) {
    const { serverId, workspaceId, agentId, draftId } = chat;
    if (chat.dotId !== botId || !serverId || !workspaceId || !agentId) continue;
    const workspaces = computers.get(serverId) ?? new Map<string, BotsKnowledgeTarget>();
    computers.set(serverId, workspaces);
    if (!workspaces.has(workspaceId) && workspaces.size < WORKSPACES_PER_COMPUTER)
      workspaces.set(workspaceId, { serverId, workspaceId, agentId, draftId, dotId: botId });
  }
  return [...computers].map(([serverId, workspaces]) => ({
    serverId,
    targets: [...workspaces.values()],
  }));
}

type Grant = Extract<BotKnowledgeResult, { type: "skill-grants" }>["skills"][number];

interface ComputerReading {
  answered: boolean;
  failed: boolean;
  grants: Map<string, Grant & { target: BotsKnowledgeTarget }>;
  offered: Map<string, BotSkillChoice>;
  proposals: Map<string, BotLearningProposal & { target: BotsKnowledgeTarget }>;
  published: (BotPublishedSkill & { target: BotsKnowledgeTarget })[] | null;
}

const grantKey = (skill: { id: string; projectId?: string | null }) =>
  JSON.stringify([skill.projectId ?? null, skill.id]);

async function readSwitches(
  ports: BotSkillsPorts,
  target: BotsKnowledgeTarget,
  into: ComputerReading,
): Promise<boolean> {
  const { serverId, agentId } = target;
  try {
    const result = await ports.request(serverId, { action: "list_skill_grants", agentId });
    if (result.type !== "skill-grants") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    for (const skill of result.skills) {
      const key = grantKey(skill);
      if (skill.enabled) {
        if (!into.grants.get(key)?.needsReview) into.grants.set(key, { ...skill, target });
      } else if (!into.offered.has(key)) {
        const choice: BotSkillChoice = {
          key: JSON.stringify([serverId, key]),
          serverId,
          name: skill.name || skill.id,
          skillId: skill.id,
          target,
        };
        if (skill.projectId) choice.projectId = skill.projectId;
        into.offered.set(key, choice);
      }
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
  target: BotsKnowledgeTarget,
  into: ComputerReading,
): Promise<void> {
  const { serverId, agentId } = target;
  try {
    const result = await ports.request(serverId, { action: "snapshot", agentId });
    if (result.type !== "snapshot") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    for (const proposal of result.snapshot.proposals)
      if (proposal.kind === "skill" && proposal.decision !== "declined")
        into.proposals.set(proposal.id, { ...proposal, target });
    // Published skills are read only through a conversation that was given record access.
    if (into.published || !result.snapshot.binding || !ports.learning?.supports(serverId)) return;
    const status = await ports.learning.request(serverId, { action: "status", agentId });
    if (status.type === "status")
      into.published = status.skills
        .filter((skill) => !skill.withdrawn)
        .map((skill) => Object.assign({ target }, skill));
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
      target: grant.target,
      skillId: grant.id,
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
      target: skill.target,
      skillId: skill.id,
      proposalId: skill.proposalId,
      digest: skill.digest,
      published: skill,
      versions: reading.published ?? [],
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
        state: proposal.decision === "pending" ? "pending" : "approved",
        learned: true,
        target: proposal.target,
        proposalId: proposal.id,
        digest: proposal.digest,
      }),
    );
  return [...installed, ...published, ...waiting];
}

/** Waiting on the Owner first, then what is in use, then what is not. */
function rank(skill: BotSkill) {
  if (skill.state === "pending") return 0;
  return skill.state === "approved" ? 2 : 1;
}

export async function readBotSkills(
  chats: readonly DotChat[],
  botId: string,
  ports: BotSkillsPorts,
): Promise<BotSkillsReading> {
  const sources = botSkillSources(chats, botId);
  const skills: BotSkill[] = [];
  const unread: string[] = [];
  const available: BotSkillChoice[] = [];
  let refused = 0;
  let refusedTarget: BotsKnowledgeTarget | undefined;
  for (const { serverId, targets } of sources) {
    if (!ports.supports(serverId)) {
      unread.push(serverId);
      continue;
    }
    const reading: ComputerReading = {
      answered: false,
      failed: false,
      grants: new Map(),
      offered: new Map(),
      proposals: new Map(),
      published: null,
    };
    for (const target of targets)
      if (await readSwitches(ports, target, reading)) await readLearned(ports, target, reading);
    if (reading.failed) unread.push(serverId);
    else if (!reading.answered) {
      refused++;
      refusedTarget ??= targets[0];
    }
    for (const [key, choice] of reading.offered)
      if (!reading.grants.has(key)) available.push(choice);
    skills.push(...skillsOf(serverId, reading));
  }
  return {
    skills: skills.toSorted((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
    started: sources.length > 0,
    refused: sources.length > 0 && refused === sources.length,
    unread,
    available: available.toSorted((a, b) => a.name.localeCompare(b.name)),
    refusedTarget,
  };
}
