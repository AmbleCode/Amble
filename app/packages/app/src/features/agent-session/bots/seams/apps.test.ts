// Apps and connections as the shared screens read them (R44 catalog, R45 per-tool switches stay with
// their owner, R47 nothing widened). Connections come from the computer's own `access_read`; a Bot's
// state for one is the narrowest of the computer's switch and mode and the Bot's own. Nothing here
// writes: every change a screen could ask for is refused with nothing sent, and a skill is never
// switched on or off from a shared screen.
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
}
let sent: Array<[string, Record<string, unknown>]> = [];

function bind(options: Options = {}) {
  sent = [];
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage"],
      features: options.features ?? { songBotAccess: true, songKnowledge: true },
    }),
    songBots: async () => ({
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
    songBotAccess: async (request: Record<string, unknown>) => {
      sent.push(["songBotAccess", request]);
      if (options.refuse) throw new Error("SONG_CONNECTIONS_DENIED");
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
    songKnowledge: async (request: Record<string, unknown>) => {
      sent.push(["songKnowledge", request]);
      if (request.action === "list_skills")
        return { type: "skills", skills: [{ id: "recap", name: "Recap", revision: DIGEST }] };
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
    expect(sent).toEqual([["songBotAccess", { action: "access_read" }]]);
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

  it("lists only the Bot's own skills, so a skill another Bot offers is not shown for it", async () => {
    bind();
    const writer = await grants.listBotGrants("", "writer");
    expect(writer.grants.filter((grant) => grant.kind === "skill").map((g) => g.ref)).toEqual([
      "recap",
    ]);
    // Skills are read per Bot's newest chat agent: Scout has none bound, so it offers none.
    const scout = await grants.listBotGrants("", "scout");
    expect(scout.grants.filter((grant) => grant.kind === "skill")).toEqual([]);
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

  it("never grants, takes back or switches anything: each write is refused and sends nothing", async () => {
    bind();
    const writes = [
      () => grants.replaceBotGrant("", "writer", "skill:recap", {}),
      () => grants.deleteBotGrant("", "writer", "skill:recap"),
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

  it("send only the read to the computer's connection settings, and no skill write", () => {
    // The one request to the connection settings is `access_read`, in the shared reader.
    const reads = [...source("shared.ts").matchAll(/songBotAccess\(\{([^}]*)\}\)/g)].map((match) =>
      match[1]!.trim(),
    );
    expect(reads).toEqual(['action: "access_read"']);
    for (const file of readdirSync(path.join(HERE, "api"))) {
      const text = readFileSync(path.join(HERE, "api", file), "utf8");
      expect(text, file).not.toMatch(/access_set_|songConnections\(/);
    }
    // Apps and grants hold no client call of their own: they read through the shared reader.
    for (const name of ["apps.ts", "bot-grants.ts"]) {
      expect(source(name), name).not.toMatch(/\bclient\./);
      expect(source(name), name).not.toMatch(/sendToHost|changeBotsDocument/);
    }
  });
});
