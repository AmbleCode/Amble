// What a Bot may use. Two kinds of grant, both kept by the computer and checked there:
//  - connections the computer lists that the Bot has set up: read here, never written from here. A
//    connection's state is the narrowest of the computer's switch and mode and the Bot's own switch
//    and mode, as the host reports them.
//  - installed skills: the Bot's switches. None is on until the owner turns it on; the computer
//    keeps the switches (owner only), and puts a skill that is on in front of the Bot's next turn.
import type { BotKnowledgeSkillGrant } from "@getpaseo/protocol/bot-knowledge";
import type {
  BotGrant,
  BotAppPage,
  BotGrantPage,
  ListBotAppsParams,
  ListBotGrantsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError, declined } from "../errors";
import { askHost, currentSeamHost, requireHost, sendToHost, type SeamHost } from "../host";
import { hostFeature } from "../principal";
import { skillKey } from "./skills";
import {
  chatsOf,
  connectionStateFor,
  page,
  readBotAccess,
  readBotsDocument,
  type ConnectionState,
} from "./shared";

const STATE_WORDS: Record<ConnectionState, string> = {
  on: "On for this Bot.",
  ask: "On. Asks you first.",
  off: "Off for this Bot.",
  blocked: "Switched off on this computer.",
};

async function connectionGrants(botId: string): Promise<BotGrant[]> {
  const access = await readBotAccess();
  if (!access) return [];
  const grants: BotGrant[] = [];
  for (const connection of access.connections) {
    const state = connectionStateFor(access, botId, connection.name);
    if (!state) continue;
    grants.push({
      id: `action:${connection.name}:connection`,
      kind: "action",
      ref: connection.name,
      action: {
        appId: connection.name,
        name: "connection",
        description: STATE_WORDS[state],
        destructive: false,
        read: false,
      },
      skill: null,
    });
  }
  return grants;
}

/** The agent a Bot's skill switches are kept with on one computer: its newest chat that runs there. */
async function skillAgentOf(botId: string, host: SeamHost): Promise<string | null> {
  const { document } = await readBotsDocument(host);
  return (
    chatsOf(document, botId).find((chat) => chat.agentId && chat.serverId === host.serverId)
      ?.agentId ?? null
  );
}

const skillRef = (skill: Pick<BotKnowledgeSkillGrant, "id" | "projectId">) => skillKey(skill);

type SkillGrant = BotGrant & { needsReview?: boolean; triggers?: string[] };

function skillGrantOf(skill: BotKnowledgeSkillGrant): SkillGrant {
  const slug = skillRef(skill);
  return {
    id: `skill:${slug}`,
    kind: "skill",
    ref: slug,
    action: null,
    skill: { slug, title: skill.name || skill.id, summary: "" },
    ...(skill.needsReview ? { needsReview: true } : {}),
    ...(skill.triggers?.length ? { triggers: skill.triggers } : {}),
  };
}

/** Every installed skill with this Bot's switch, as its computer reports them. */
async function readSkillSwitches(
  host: SeamHost,
  agentId: string,
): Promise<readonly BotKnowledgeSkillGrant[]> {
  const result = await askHost(
    (client) => client.botKnowledge({ action: "list_skill_grants", agentId }),
    host,
  );
  if (result.type !== "skill-grants") {
    throw new ApiError("This computer could not say which skills are on.", 409, "BOT_GRANT_UNREAD");
  }
  return result.skills;
}

/** The skills switched on for the Bot. A computer that cannot say (older, or no chat yet) lists none. */
async function skillGrants(botId: string): Promise<BotGrant[]> {
  const host = currentSeamHost();
  if (!host || !hostFeature("botKnowledge")) return [];
  try {
    const agentId = await skillAgentOf(botId, host);
    if (!agentId) return [];
    return (await readSkillSwitches(host, agentId)).filter((s) => s.enabled).map(skillGrantOf);
  } catch {
    return [];
  }
}

const SKILL_GRANT_PREFIX = "skill:";

/** Switches one skill for one Bot on the computer that holds the Bot's chat; returns its switch. */
async function setSkillSwitch(botId: string, grantId: string, enabled: boolean): Promise<BotGrant> {
  if (!grantId.startsWith(SKILL_GRANT_PREFIX)) {
    throw notAvailableGrant(enabled);
  }
  const host = requireHost();
  const agentId = await skillAgentOf(botId, host);
  if (!agentId) {
    throw new ApiError(
      "This Bot has no chat on this computer yet. Start one to choose its skills.",
      409,
      "BOT_NOT_STARTED",
    );
  }
  const slug = grantId.slice(SKILL_GRANT_PREFIX.length);
  const skill = (await readSkillSwitches(host, agentId)).find((row) => skillRef(row) === slug);
  if (!skill) throw new ApiError(`There is no skill ${slug}.`, 404, "SKILL_NOT_FOUND");
  if (!enabled && !skill.enabled) {
    throw new ApiError("This Bot is already without it.", 404, "BOT_GRANT_NOT_FOUND");
  }
  const result = await sendToHost(
    "BOT_KNOWLEDGE_OUTCOME_UNKNOWN",
    (client) =>
      client.botKnowledge({
        action: "set_skill_grant",
        agentId,
        skillId: skill.id,
        ...(skill.projectId ? { projectId: skill.projectId } : {}),
        enabled,
      }),
    host,
  );
  const now =
    result.type === "skill-grants" ? result.skills.find((row) => skillRef(row) === slug) : null;
  if (!now || now.enabled !== enabled) {
    throw new ApiError("The skill could not be switched.", 409, "BOT_KNOWLEDGE_CONFLICT");
  }
  return skillGrantOf(now);
}

/** Sets the keywords that offer one switched-on skill; the approved skill text is not touched. */
async function setSkillKeywords(
  botId: string,
  grantId: string,
  triggers: string[],
): Promise<BotGrant> {
  if (!grantId.startsWith(SKILL_GRANT_PREFIX)) throw notAvailableGrant(true);
  const host = requireHost();
  const agentId = await skillAgentOf(botId, host);
  if (!agentId) {
    throw new ApiError(
      "This Bot has no chat on this computer yet. Start one to choose its skills.",
      409,
      "BOT_NOT_STARTED",
    );
  }
  const slug = grantId.slice(SKILL_GRANT_PREFIX.length);
  const skill = (await readSkillSwitches(host, agentId)).find((row) => skillRef(row) === slug);
  if (!skill?.enabled) throw new ApiError(`There is no skill ${slug}.`, 404, "SKILL_NOT_FOUND");
  const result = await sendToHost(
    "BOT_KNOWLEDGE_OUTCOME_UNKNOWN",
    (client) =>
      client.botKnowledge({
        action: "set_skill_triggers",
        agentId,
        skillId: skill.id,
        ...(skill.projectId ? { projectId: skill.projectId } : {}),
        triggers,
      }),
    host,
  );
  const now =
    result.type === "skill-grants" ? result.skills.find((row) => skillRef(row) === slug) : null;
  if (!now) throw new ApiError("The keywords could not be saved.", 409, "BOT_KNOWLEDGE_CONFLICT");
  return skillGrantOf(now);
}

/** An app is never switched from a shared screen; only skills are. */
function notAvailableGrant(enabled: boolean): ApiError {
  return new ApiError(
    enabled
      ? "Switching an app on from this screen is not available in Amble."
      : "Switching an app off from this screen is not available in Amble.",
    501,
    "NOT_AVAILABLE_IN_AMBLE",
  );
}

export async function listBotGrants(
  _organizationId: string,
  botId: string,
  params?: ListBotGrantsParams,
): Promise<BotGrantPage> {
  const grants = [...(await connectionGrants(botId)), ...(await skillGrants(botId))].sort((x, y) =>
    x.id.localeCompare(y.id),
  );
  const { items, nextCursor } = page(grants, params);
  return { grants: items, nextCursor };
}

export async function listBotApps(
  _organizationId: string,
  _botId: string,
  _params?: ListBotAppsParams,
): Promise<BotAppPage> {
  return { apps: [], nextCursor: null };
}

// Giving a Bot an app is a host access setting, changed only in the Bot's own Amble settings, where
// the person sees what it allows. Nothing here grants or takes back an app. A skill is switched on
// or off here, and only here: the computer keeps the switch and allows it to the owner alone. What a
// skill says still changes only when a Bot proposes it and the person decides.
export const batchUpdateBotGrants = declined("Giving a Bot apps from this screen");
export const translateBotGrants = declined("Giving a Bot apps from this screen");
export const replayBotGrants = declined("Giving a Bot apps from this screen");
export async function replaceBotGrant(
  _organizationId: string,
  botId: string,
  grantId: string,
  body?: unknown,
): Promise<BotGrant> {
  const triggers = (body as { triggers?: unknown } | undefined)?.triggers;
  if (Array.isArray(triggers) && triggers.every((word) => typeof word === "string"))
    return setSkillKeywords(botId, grantId, triggers);
  return setSkillSwitch(botId, grantId, true);
}
export async function deleteBotGrant(
  _organizationId: string,
  botId: string,
  grantId: string,
): Promise<void> {
  await setSkillSwitch(botId, grantId, false);
}
export const giveBotApp = declined("Giving a Bot apps from this screen");
export const takeBackBotApp = declined("Giving a Bot apps from this screen");
export const approveBotApp = declined("Giving a Bot apps from this screen");
export const replaceAppTeamGrants = declined("Sharing an app with a team");
