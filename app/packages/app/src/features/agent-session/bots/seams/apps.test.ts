// Apps and connections as the shared screens read them (R44 catalog, R45 per-tool switches stay with
// their owner, R47 nothing widened). Connections come from the computer's own `access_read`; a Bot's
// state for one is the narrowest of the computer's switch and mode and the Bot's own. Nothing here
// writes an app: every change to one is refused with nothing sent. A skill is the exception: its
// switch for a Bot is kept by the computer, and only that switch is sent.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as apps from "./api/apps";
import * as grants from "./api/bot-grants";
import { ApiError } from "./errors";
import { bindSeamHost, type SeamClient } from "./host";
import { setKeyStoreForTests } from "./storage";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT = "11111111-1111-4111-8111-111111111111";
const DIGEST = "a".repeat(64);

type Mode = "off" | "ask" | "allowed";
interface Options {
  hostMode?: Mode;
  botMode?: Mode;
  features?: Record<string, boolean>;
  refuse?: boolean;
  /** Skills switched on at the start, as `projectId:id` or `id` (the computer keeps them). */
  on?: string[];
  /** The computer refuses a skill switch as it would a person who is not the Owner. */
  denySwitch?: boolean;
  /** The computer predates skill switches. */
  oldHost?: boolean;
}
let sent: Array<[string, Record<string, unknown>]> = [];

function bind(options: Options = {}) {
  sent = [];
  const on = new Set(options.on ?? []);
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage"],
      features: options.features ?? { botAccess: true, botKnowledge: true },
    }),
    bots: async () => ({
      type: "document",
      generation: 1,
      document: {
        version: 1,
        bots: [
          { id: "writer", name: "Writer", instructions: "", spaceId: null },
          { id: "scout", name: "Scout", instructions: "", spaceId: null },
        ],
        spaces: [],
        projects: [],
        chats: [
          {
            draftId: "c1",
            dotId: "writer",
            pageId: null,
            title: "Notes",
            createdAt: 1,
            serverId: "host",
            workspaceId: "w",
            agentId: AGENT,
          },
        ],
      },
    }),
    botAccess: async (request: Record<string, unknown>) => {
      sent.push(["botAccess", request]);
      if (options.refuse) throw new Error("BOT_CONNECTIONS_DENIED");
      return {
        type: "bot-access",
        access: {
          revision: DIGEST,
          host: { mode: options.hostMode ?? "allowed" },
          connections: [
            { name: "mail", transport: "http", supported: true, allowed: true },
            { name: "files", transport: "stdio", supported: true, allowed: false },
            { name: "old", transport: "sse", supported: false, allowed: true },
          ],
          bots: [
            {
              dotId: "writer",
              mode: options.botMode ?? "allowed",
              connections: [
                { name: "mail", enabled: true },
                { name: "files", enabled: true },
                { name: "old", enabled: true },
              ],
            },
            { dotId: "scout", mode: "allowed", connections: [{ name: "mail", enabled: false }] },
          ],
        },
      };
    },
    botKnowledge: async (request: Record<string, unknown>) => {
      sent.push(["botKnowledge", request]);
      if (request.action === "list_skills")
        return { type: "skills", skills: [{ id: "recap", name: "Recap", revision: DIGEST }] };
      if (request.action === "list_skill_grants" || request.action === "set_skill_grant") {
        if (options.oldHost) throw new Error("BOT_KNOWLEDGE_INVALID");
        if (request.action === "set_skill_grant") {
          if (options.denySwitch) throw new Error("BOT_KNOWLEDGE_DENIED");
          if (request.enabled) on.add(request.skillId as string);
          else on.delete(request.skillId as string);
        }
        return {
          type: "skill-grants",
          skills: [{ id: "recap", name: "Recap", enabled: on.has("recap") }],
        };
      }
      return { type: "snapshot" };
    },
  };
  bindSeamHost({ serverId: "host", client: client as unknown as SeamClient });
}

beforeEach(() => {
  setKeyStoreForTests({ getItem: async () => null, setItem: async () => undefined });
});
afterEach(() => bindSeamHost(null));

describe("the computer's connections as apps", () => {
  it("lists each connection the computer reports, switched on only when it can run", async () => {
    bind();
    expect(await apps.listHostApps()).toEqual([
      { id: "files", title: "files", on: false },
      { id: "mail", title: "mail", on: true },
      { id: "old", title: "old", on: false },
    ]);
    expect(sent).toEqual([["botAccess", { action: "access_read" }]]);
  });

  it("lists none when the computer offers no connection settings, or refuses the person", async () => {
    bind({ features: {} });
    expect(await apps.listHostApps()).toEqual([]);
    expect(sent).toEqual([]);
    bind({ refuse: true });
    expect(await apps.listHostApps()).toEqual([]);
  });

  it("lists none with no computer bound", async () => {
    bindSeamHost(null);
    expect(await apps.listHostApps()).toEqual([]);
  });

  it("offers no directory and refuses to add, change or remove an app, sending nothing", async () => {
    bind();
    expect((await apps.getAppSetup("")).directoryAvailable).toBe(false);
    for (const change of [
      () => apps.createApp("", {}),
      () => apps.deleteApp("", "mail"),
      () => apps.replaceApp("", "mail", {}),
    ]) {
      await expect(change()).rejects.toMatchObject({ status: 501 });
    }
    expect(sent).toEqual([]);
  });
});

describe("what a Bot has of them", () => {
  const states = async (botId: string, options?: Options) => {
    bind(options);
    const page = await grants.listBotGrants("", botId);
    return Object.fromEntries(
      page.grants
        .filter((grant) => grant.kind === "action")
        .map((g) => [g.ref, g.action?.description]),
    );
  };

  it("says where each stands for the Bot: on, switched off on the computer, or not supported", async () => {
    expect(await states("writer")).toEqual({
      files: "Switched off on this computer.",
      mail: "On for this Bot.",
      old: "Switched off on this computer.",
    });
  });

  it("takes the narrowest of the computer's mode and the Bot's own", async () => {
    expect((await states("writer", { hostMode: "ask" })).mail).toBe("On. Asks you first.");
    expect((await states("writer", { botMode: "ask" })).mail).toBe("On. Asks you first.");
    expect((await states("writer", { hostMode: "off" })).mail).toBe("Off for this Bot.");
    expect((await states("writer", { botMode: "off" })).mail).toBe("Off for this Bot.");
    // The Bot's own switch for a connection.
    expect(await states("scout")).toEqual({ mail: "Off for this Bot." });
  });

  it("lists only the skills switched on for the Bot: none until the owner turns one on", async () => {
    bind();
    const skillRefs = async (botId: string) =>
      (await grants.listBotGrants("", botId)).grants
        .filter((grant) => grant.kind === "skill")
        .map((g) => g.ref);
    expect(await skillRefs("writer")).toEqual([]);
    bind({ on: ["recap"] });
    expect(await skillRefs("writer")).toEqual(["recap"]);
    // Scout has no chat on a computer yet, so nothing can be on for it.
    expect(await skillRefs("scout")).toEqual([]);
  });

  it("lists no skill grants from a computer that predates the switches", async () => {
    bind({ oldHost: true });
    const page = await grants.listBotGrants("", "writer");
    expect(page.grants.filter((grant) => grant.kind === "skill")).toEqual([]);
  });

  it("switches a skill on and off through the computer, and sends nothing else", async () => {
    bind();
    const on = await grants.replaceBotGrant("", "writer", "skill:recap", {});
    expect(on).toMatchObject({ id: "skill:recap", kind: "skill", ref: "recap" });
    expect(sent.filter(([name]) => name === "botKnowledge").map(([, r]) => r)).toEqual([
      { action: "list_skill_grants", agentId: AGENT },
      { action: "set_skill_grant", agentId: AGENT, skillId: "recap", enabled: true },
    ]);
    expect((await grants.listBotGrants("", "writer")).grants.map((g) => g.id)).toContain(
      "skill:recap",
    );
    await grants.deleteBotGrant("", "writer", "skill:recap");
    expect(sent.at(-1)).toEqual([
      "botKnowledge",
      { action: "set_skill_grant", agentId: AGENT, skillId: "recap", enabled: false },
    ]);
    expect((await grants.listBotGrants("", "writer")).grants.map((g) => g.id)).not.toContain(
      "skill:recap",
    );
  });

  it("says so when a skill is already off, is unknown, or the Bot has no chat here", async () => {
    bind();
    await expect(grants.deleteBotGrant("", "writer", "skill:recap")).rejects.toMatchObject({
      status: 404,
      code: "BOT_GRANT_NOT_FOUND",
    });
    await expect(grants.replaceBotGrant("", "writer", "skill:nope", {})).rejects.toMatchObject({
      status: 404,
      code: "SKILL_NOT_FOUND",
    });
    await expect(grants.replaceBotGrant("", "scout", "skill:recap", {})).rejects.toMatchObject({
      status: 409,
      code: "BOT_NOT_STARTED",
    });
    expect(sent.some(([, r]) => r.action === "set_skill_grant")).toBe(false);
  });

  it("shows the computer's refusal when the person is not its owner", async () => {
    bind({ denySwitch: true });
    await expect(grants.replaceBotGrant("", "writer", "skill:recap", {})).rejects.toMatchObject({
      status: 403,
      code: "BOT_KNOWLEDGE_DENIED",
    });
  });

  it("keeps the grants in order of their id, a page at a time", async () => {
    bind();
    const all = await grants.listBotGrants("", "writer");
    const ids = all.grants.map((grant) => grant.id);
    expect(ids).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
    const first = await grants.listBotGrants("", "writer", { limit: 2 });
    expect(first.grants).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
  });

  it("never gives or takes back an app: each write is refused and sends nothing", async () => {
    bind();
    const writes = [
      () => grants.replaceBotGrant("", "writer", "action:mail:connection", {}),
      () => grants.deleteBotGrant("", "writer", "action:mail:connection"),
      () => grants.batchUpdateBotGrants("", "writer", {}),
      () => grants.giveBotApp("", "writer", "mail"),
      () => grants.takeBackBotApp("", "writer", "mail"),
      () => grants.approveBotApp("", "writer", "mail"),
    ];
    for (const write of writes) {
      const error = await write().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 501, code: "NOT_AVAILABLE_IN_AMBLE" });
    }
    expect(sent).toEqual([]);
  });
});

describe("the Apps seams stay read only", () => {
  const source = (name: string) => readFileSync(path.join(HERE, "api", name), "utf8");

  it("send only the read to the computer's connection settings, and no app write", () => {
    // The one request to the connection settings is `access_read`, in the shared reader.
    const reads = [...source("shared.ts").matchAll(/botAccess\(\{([^}]*)\}\)/g)].map((match) =>
      match[1]!.trim(),
    );
    expect(reads).toEqual(['action: "access_read"']);
    for (const file of readdirSync(path.join(HERE, "api"))) {
      const text = readFileSync(path.join(HERE, "api", file), "utf8");
      expect(text, file).not.toMatch(/access_set_|botConnections\(/);
    }
    // Apps and grants hold no client call of their own: they read through the shared reader.
    expect(source("apps.ts")).not.toMatch(/\bclient\./);
    expect(source("apps.ts")).not.toMatch(/sendToHost|changeBotsDocument/);
    // Grants send the skill switches and their keywords and nothing else, and never change the Bots document.
    const requests = [
      ...source("bot-grants.ts").matchAll(/client\.(\w+)\(\{\s*action: "(\w+)"/g),
    ].map((match) => `${match[1]}:${match[2]}`);
    expect(requests.sort()).toEqual([
      "botKnowledge:list_skill_grants",
      "botKnowledge:set_skill_grant",
      "botKnowledge:set_skill_triggers",
    ]);
    expect(source("bot-grants.ts")).not.toMatch(/changeBotsDocument/);
  });
});
