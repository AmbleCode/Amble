// What a Bot may use. Grants are host access settings, read for the Bot's Apps screen and never
// written from it: the connections the computer lists that the Bot has set up, and the skills the
// Bot offers. A connection's state is the narrowest of the computer's switch and mode and the
// Bot's own switch and mode, as the host reports them.
import type {
  BotGrant,
  BotAppPage,
  BotGrantPage,
  ListBotAppsParams,
  ListBotGrantsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";
import { listSkills } from "./skills";
import { connectionStateFor, page, readBotAccess, type ConnectionState } from "./shared";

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

async function skillGrants(botId: string): Promise<BotGrant[]> {
  const grants: BotGrant[] = [];
  let cursor: string | null | undefined;
  do {
    const answer = await listSkills("", cursor ? { cursor } : undefined);
    for (const skill of answer.skills) {
      if (!skill.botIds.includes(botId)) continue;
      grants.push({
        id: `skill:${skill.slug}`,
        kind: "skill",
        ref: skill.slug,
        action: null,
        skill: { slug: skill.slug, title: skill.title, summary: skill.summary },
      });
    }
    cursor = answer.nextCursor;
  } while (cursor);
  return grants;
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
// the person sees what it allows. Nothing here grants or takes back access. A skill is not switched
// from here either: it changes when the Bot proposes it and the person decides.
export const batchUpdateBotGrants = declined("Giving a Bot apps from this screen");
export const translateBotGrants = declined("Giving a Bot apps from this screen");
export const replayBotGrants = declined("Giving a Bot apps from this screen");
export const replaceBotGrant = declined("Switching a skill or an app on from this screen");
export const deleteBotGrant = declined("Switching a skill or an app off from this screen");
export const giveBotApp = declined("Giving a Bot apps from this screen");
export const takeBackBotApp = declined("Giving a Bot apps from this screen");
export const approveBotApp = declined("Giving a Bot apps from this screen");
export const replaceAppTeamGrants = declined("Sharing an app with a team");
