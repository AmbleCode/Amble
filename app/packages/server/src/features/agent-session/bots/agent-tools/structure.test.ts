import { describe, expect, it } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import type { BotAssignmentStore } from "./management.js";
import { BotsAgentSetupService } from "./setup.js";
import { applyChordsProjectChange, applyChordsSpaceChange } from "./structure.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const baseDocument: SongBotDocument = {
  version: 1,
  bots: [{ id: "dot-a", name: "A", instructions: "", spaceId: null }],
  spaces: [{ id: "space-1", name: "Research", description: "" }],
  projects: [{ id: "project-1", name: "Growth", spaceId: null, dotIds: ["dot-a"] }],
  chats: [],
};

describe("Chords structure changes", () => {
  it("creates, renames, repoints and deletes a project without touching bots", () => {
    const created = applyChordsProjectChange(
      baseDocument,
      { action: "create", name: "Launch", spaceId: "space-1" },
      () => "n1",
    );
    expect(created.projectId).toBe("project-n1");
    expect(created.document.projects.at(-1)).toEqual({
      id: "project-n1",
      name: "Launch",
      spaceId: "space-1",
      dotIds: [],
    });
    const renamed = applyChordsProjectChange(created.document, {
      action: "rename",
      projectId: "project-n1",
      name: "Launch 2",
    });
    expect(renamed.document.projects.at(-1)?.name).toBe("Launch 2");
    const moved = applyChordsProjectChange(renamed.document, {
      action: "set_space",
      projectId: "project-n1",
      spaceId: null,
    });
    expect(moved.document.projects.at(-1)?.spaceId).toBeNull();
    const removed = applyChordsProjectChange(moved.document, {
      action: "delete",
      projectId: "project-1",
    });
    expect(removed.document.projects.map((p) => p.id)).toEqual(["project-n1"]);
    expect(removed.document.bots).toEqual(baseDocument.bots);
  });

  it("rejects unknown projects and Spaces", () => {
    expect(() =>
      applyChordsProjectChange(baseDocument, { action: "rename", projectId: "x", name: "n" }),
    ).toThrow("CHORDS_BOT_PROJECT_NOT_FOUND");
    expect(() =>
      applyChordsProjectChange(baseDocument, { action: "create", name: "n", spaceId: "nope" }),
    ).toThrow("CHORDS_BOT_SPACE_NOT_FOUND");
  });

  it("creates an empty Space that no bot may use, and updates its text", () => {
    const created = applyChordsSpaceChange(
      baseDocument,
      { action: "create", name: "Notes", description: "d" },
      () => "s2",
    );
    expect(created.document.spaces.at(-1)).toEqual({
      id: "space-s2",
      name: "Notes",
      description: "d",
    });
    expect(created.document.bots[0]?.authorizedSpaceIds).toBeUndefined();
    const updated = applyChordsSpaceChange(created.document, {
      action: "update",
      spaceId: "space-s2",
      name: "Notes 2",
    });
    expect(updated.document.spaces.at(-1)).toMatchObject({ name: "Notes 2", description: "d" });
    expect(() =>
      applyChordsSpaceChange(baseDocument, { action: "update", spaceId: "space-1" }),
    ).toThrow("CHORDS_BOT_ASSIGNMENT_INVALID");
  });
});

const bot = {
  agentId: "bot-a",
  status: "idle",
  provider: "codex",
  labels: {
    [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
      version: 1,
      dotId: "dot-a",
      name: "A",
      instructions: "x",
      createdAt: 1,
    }),
  },
};
const owner = { agentId: "owner-agent", status: "idle", provider: "claude", labels: {} };

function toolsFor(callerAgentId: string, inputDocument: SongBotDocument = baseDocument) {
  let generation = 1;
  let document = structuredClone(inputDocument);
  let creators: Record<string, string> = {};
  const assignments: BotAssignmentStore = {
    read: async () => ({ generation, document }),
    write: async (expected, next) => {
      if (expected !== generation) return { type: "conflict", generation };
      generation += 1;
      document = next;
      return { type: "saved", generation, document };
    },
  };
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    launch: async () => {},
    enroll: async () => {},
    publish: async () => {},
    candidates: async () => ({ agents: [bot, owner] }),
    assignments,
    spaceCreators: {
      read: async () => ({ ...creators }),
      write: async (next: Record<string, string>) => {
        creators = next;
      },
    },
  } as unknown as BotsAgentToolsPort;
  const map = new Map<string, PaseoToolDefinition>();
  registerBotsAgentToolsInScope({ callerAgentId, agentSchemas: true }, port, (n, c, h) => {
    map.set(n, { name: n, ...c, handler: h });
  });
  return { map, document: () => document, creators: () => creators };
}

describe("Chords structure tools", () => {
  it("lets an owner agent create a project and Space and persists them", async () => {
    const f = toolsFor("owner-agent");
    const space = await f.map
      .get("manage_bots_space")!
      .handler({ action: "create", name: "Notes" }, {} as never);
    expect(space.structuredContent).toMatchObject({ action: "create", generation: 2 });
    await f.map
      .get("manage_bots_project")!
      .handler({ action: "create", name: "Launch" }, {} as never);
    expect(f.document().spaces).toHaveLength(2);
    expect(f.document().projects).toHaveLength(2);
  });

  it("lets a Bot create a Space and delete only the Spaces it created", async () => {
    const f = toolsFor("bot-a");
    const created = await f.map
      .get("manage_bots_space")!
      .handler({ action: "create", name: "Mine" }, {} as never);
    const spaceId = (created.structuredContent as { spaceId: string }).spaceId;
    expect(f.creators()).toEqual({ [spaceId]: "dot-a" });
    await expect(
      f.map
        .get("manage_bots_space")!
        .handler({ action: "update", spaceId, name: "Renamed" }, {} as never),
    ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
    await expect(
      f.map
        .get("manage_bots_space")!
        .handler({ action: "delete", spaceId: "space-1" }, {} as never),
    ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
    await f.map.get("manage_bots_space")!.handler({ action: "delete", spaceId }, {} as never);
    expect(f.document().spaces.map((s) => s.id)).toEqual(["space-1"]);
    expect(f.creators()).toEqual({});
  });

  it("lets a Bot grant and revoke a Space it created, and nothing else", async () => {
    const f = toolsFor("bot-a");
    const created = await f.map
      .get("manage_bots_space")!
      .handler({ action: "create", name: "Mine" }, {} as never);
    const spaceId = (created.structuredContent as { spaceId: string }).spaceId;
    const assign = f.map.get("assign_bot")!;
    const granted = await assign.handler(
      { agentId: "bot-a", authorizeSpaceIds: [spaceId] },
      {} as never,
    );
    expect(granted.structuredContent).not.toHaveProperty("status");
    expect(f.document().bots[0]?.authorizedSpaceIds).toEqual([spaceId]);
    await assign.handler({ agentId: "bot-a", revokeSpaceIds: [spaceId] }, {} as never);
    expect(f.document().bots[0]?.authorizedSpaceIds).toEqual([]);
    // A Space the owner made, or a default Space, stays owner-approved.
    await expect(
      assign.handler({ agentId: "bot-a", authorizeSpaceIds: ["space-1"] }, {} as never),
    ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
    await expect(assign.handler({ agentId: "bot-a", spaceId }, {} as never)).rejects.toThrow(
      "SONG_AGENT_SETUP_DENIED",
    );
  });

  it("caps how many Spaces one Bot may create", async () => {
    const f = toolsFor("bot-a");
    for (let i = 0; i < 16; i += 1) {
      await f.map
        .get("manage_bots_space")!
        .handler({ action: "create", name: `S${i}` }, {} as never);
    }
    await expect(
      f.map.get("manage_bots_space")!.handler({ action: "create", name: "more" }, {} as never),
    ).rejects.toThrow("CHORDS_BOT_SPACE_LIMIT");
  });

  it("keeps a Space the Bot created deletable by the owner agent too", async () => {
    const f = toolsFor("owner-agent");
    const created = await f.map
      .get("manage_bots_space")!
      .handler({ action: "create", name: "Owner" }, {} as never);
    const spaceId = (created.structuredContent as { spaceId: string }).spaceId;
    await f.map.get("manage_bots_space")!.handler({ action: "delete", spaceId }, {} as never);
    expect(f.document().spaces.map((s) => s.id)).toEqual(["space-1"]);
  });

  it("lets a Bot create and keep its own project, and refuses a Space link", async () => {
    const f = toolsFor("bot-a");
    await expect(
      f.map
        .get("manage_bots_project")!
        .handler({ action: "create", name: "x", spaceId: "space-1" }, {} as never),
    ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
    const created = await f.map
      .get("manage_bots_project")!
      .handler({ action: "create", name: "Marketing" }, {} as never);
    expect(created.structuredContent).toMatchObject({ action: "create", generation: 2 });
    const project = f
      .document()
      .projects.find(
        (row) => row.id === (created.structuredContent as { projectId: string }).projectId,
      );
    expect(project?.dotIds).toEqual(["dot-a"]);
    await f.map
      .get("manage_bots_project")!
      .handler({ action: "rename", projectId: project!.id, name: "Marketing 2" }, {} as never);
    expect(f.document().projects.find((row) => row.id === project!.id)?.name).toBe("Marketing 2");
    await expect(
      f.map
        .get("manage_bots_project")!
        .handler({ action: "set_space", projectId: project!.id, spaceId: null }, {} as never),
    ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
  });

  it("refuses a Chords bot a project it does not belong to", async () => {
    const ownerTools = toolsFor("owner-agent");
    const created = await ownerTools.map
      .get("manage_bots_project")!
      .handler({ action: "create", name: "Owner only" }, {} as never);
    const projectId = (created.structuredContent as { projectId: string }).projectId;
    const f = toolsFor("bot-a");
    f.document().projects.push(
      ...ownerTools.document().projects.filter((row) => row.id === projectId),
    );
    await expect(
      f.map.get("manage_bots_project")!.handler({ action: "delete", projectId }, {} as never),
    ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
    await expect(
      f.map
        .get("manage_bots_space")!
        .handler({ action: "delete", spaceId: "space-1" }, {} as never),
    ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
  });

  it("lets an owner agent delete a Space and clears every reference to it", async () => {
    const f = toolsFor(
      "owner-agent",
      structuredClone({
        ...baseDocument,
        bots: [
          {
            id: "dot-a",
            name: "A",
            instructions: "",
            spaceId: "space-1",
            authorizedSpaceIds: ["space-1"],
          },
        ],
        projects: [{ id: "project-1", name: "Growth", spaceId: "space-1", dotIds: ["dot-a"] }],
      }),
    );
    const result = await f.map
      .get("manage_bots_space")!
      .handler({ action: "delete", spaceId: "space-1" }, {} as never);
    expect(result.structuredContent).toMatchObject({
      action: "delete",
      spaceId: "space-1",
      generation: 2,
    });
    expect(f.document().spaces).toEqual([]);
    expect(f.document().projects[0]?.spaceId).toBeNull();
    expect(f.document().bots[0]).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
  });

  it("refuses to delete a Space that is missing or linked to host pages", () => {
    expect(() =>
      applyChordsSpaceChange(baseDocument, { action: "delete", spaceId: "nope" }),
    ).toThrow("CHORDS_BOT_SPACE_NOT_FOUND");
    const bound: SongBotDocument = {
      ...baseDocument,
      spaces: [
        {
          id: "space-1",
          name: "Research",
          description: "",
          hostBinding: { serverId: "host-1", spaceId: "host-space" },
        },
      ],
    };
    expect(() => applyChordsSpaceChange(bound, { action: "delete", spaceId: "space-1" })).toThrow(
      "CHORDS_BOT_SPACE_HOST_BOUND",
    );
  });

  it("adds and removes Bots in a project, and reports project status", async () => {
    const f = toolsFor("bot-a");
    const added = await f.map
      .get("manage_bots_project_members")!
      .handler({ projectId: "project-1", action: "add", agentIds: ["bot-a"] }, {} as never);
    expect(added.structuredContent).toMatchObject({ action: "add", botIds: ["dot-a"] });
    const status = await f.map
      .get("get_bots_project")!
      .handler({ projectId: "project-1" }, {} as never);
    expect(status.structuredContent).toMatchObject({
      projects: [{ id: "project-1", name: "Growth", spaceId: null, spaceName: null }],
    });
    const removed = await f.map
      .get("manage_bots_project_members")!
      .handler({ projectId: "project-1", action: "remove", agentIds: ["bot-a"] }, {} as never);
    expect(removed.structuredContent).toMatchObject({ action: "remove", botIds: [] });
  });

  it("adopts a canonical bot into the document when adding it to a project", async () => {
    const document: SongBotDocument = {
      version: 1,
      bots: [],
      spaces: [],
      projects: [{ id: "project-marketing", name: "Marketing", spaceId: null, dotIds: [] }],
      chats: [],
    };
    const f = toolsFor("owner-agent", document);
    const added = await f.map
      .get("manage_bots_project_members")!
      .handler({ projectId: "project-marketing", action: "add", agentIds: ["bot-a"] }, {} as never);
    expect(added.structuredContent).toMatchObject({ botIds: ["dot-a"] });
    expect(f.document().bots).toMatchObject([
      { id: "dot-a", name: "A", instructions: "x", spaceId: null },
    ]);
  });

  it("shows a Bot only its own projects and an owner agent every project", async () => {
    const ownerTools = toolsFor("owner-agent");
    const ownerStatus = await ownerTools.map.get("get_bots_project")!.handler({}, {} as never);
    expect(ownerStatus.structuredContent).toMatchObject({
      projects: [{ id: "project-1", name: "Growth", mine: false }],
    });
    const botTools = toolsFor("bot-a");
    const botStatus = await botTools.map.get("get_bots_project")!.handler({}, {} as never);
    expect(botStatus.structuredContent).toMatchObject({
      projects: [{ id: "project-1", name: "Growth", mine: true }],
    });
    const members = (botStatus.structuredContent as { projects: Array<{ members: unknown[] }> })
      .projects[0]!.members;
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({ agentId: "bot-a", dotId: "dot-a", status: "idle" });
  });
});
