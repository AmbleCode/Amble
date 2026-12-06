import { expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { BotsPetsError } from "../pet-library/index.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

function descriptor(dotId: string, name: string) {
  return { version: 1 as const, dotId, name, instructions: `You are ${name}`, createdAt: 1 };
}

function document(): SongBotDocument {
  return {
    version: 1,
    bots: [
      { id: "dot-a", name: "A", instructions: "a", spaceId: null, authorizedSpaceIds: [] },
      { id: "dot-b", name: "B", instructions: "b", spaceId: null, authorizedSpaceIds: [] },
    ],
    spaces: [],
    projects: [],
    chats: [],
  };
}

const LIBRARY = [{ id: "yoimiya", name: "Yoimiya" }];

function fixture(options: { libraryDown?: boolean; document?: SongBotDocument } = {}) {
  let generation = 0;
  let current = options.document ?? document();
  const store = {
    read: vi.fn(async () => ({ generation, document: structuredClone(current) })),
    write: vi.fn(async (expected: number, next: SongBotDocument) => {
      if (expected !== generation) return { type: "conflict" as const, generation };
      generation += 1;
      current = structuredClone(next);
      return { type: "saved" as const, generation, document: structuredClone(current) };
    }),
  };
  const pets = {
    execute: vi.fn(async (access: { actor: string }, request: { action: string }) => {
      if (options.libraryDown) throw new BotsPetsError("SONG_PETS_UNAVAILABLE");
      expect(access.actor).toBe("owner");
      expect(request.action).toBe("list");
      return {
        type: "list" as const,
        pets: LIBRARY.map((pet) =>
          Object.assign({}, pet, {
            mime: "image/png" as const,
            width: 1536,
            height: 1872,
            bytes: 10,
            revision: "0".repeat(64),
            createdAt: 1,
          }),
        ),
      };
    }),
  };
  const authorize = vi.fn(async (_caller: string, _target?: string) => true);
  const port = {
    authorize,
    candidates: async () => ({
      agents: [
        { agentId: "owner", labels: {}, status: "idle", provider: "claude" },
        ...[
          ["agent-a", "dot-a", "A"],
          ["agent-b", "dot-b", "B"],
        ].map(([agentId, dotId, name]) => ({
          agentId,
          labels: { [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor(dotId, name)) },
          title: name,
          status: "idle",
          provider: "codex",
        })),
      ],
    }),
    assignments: store,
    pets,
  } as unknown as BotsAgentToolsPort;
  return { port, store, pets, authorize, current: () => current };
}

function tools(port: BotsAgentToolsPort, callerAgentId: string) {
  const map = new Map<string, PaseoToolDefinition>();
  registerBotsAgentToolsInScope({ callerAgentId, agentSchemas: true }, port, (name, config, h) => {
    map.set(name, { name, ...config, handler: h });
  });
  return map;
}

test("set_bot_pet is registered only when the host has a pet library", () => {
  const f = fixture();
  expect(tools(f.port, "owner").has("set_bot_pet")).toBe(true);
  expect(tools({ ...f.port, pets: undefined }, "owner").has("set_bot_pet")).toBe(false);
});

test("an owner agent sets another Bot's pet from the library", async () => {
  const f = fixture();
  const result = await tools(f.port, "owner")
    .get("set_bot_pet")!
    .handler({ agentId: "agent-a", petId: "yoimiya" }, {});
  expect(result.structuredContent).toMatchObject({
    agentId: "agent-a",
    petId: "yoimiya",
    petName: "Yoimiya",
    mascot: "mypet:yoimiya",
  });
  expect(f.current().bots.find((bot) => bot.id === "dot-a")?.mascot).toBe("mypet:yoimiya");
  expect(f.current().bots.find((bot) => bot.id === "dot-b")?.mascot).toBeUndefined();
});

test("a Bot sets its own pet and may omit agentId", async () => {
  const f = fixture();
  await tools(f.port, "agent-b").get("set_bot_pet")!.handler({ petId: "yoimiya" }, {});
  expect(f.current().bots.find((bot) => bot.id === "dot-b")?.mascot).toBe("mypet:yoimiya");
  expect(f.current().bots.find((bot) => bot.id === "dot-a")?.mascot).toBeUndefined();
});

test("a Bot cannot change another Bot's pet", async () => {
  const f = fixture();
  await expect(
    tools(f.port, "agent-b")
      .get("set_bot_pet")!
      .handler({ agentId: "agent-a", petId: "yoimiya" }, {}),
  ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
  expect(f.store.write).not.toHaveBeenCalled();
});

test("an owner agent must name the Bot", async () => {
  const f = fixture();
  await expect(
    tools(f.port, "owner").get("set_bot_pet")!.handler({ petId: "yoimiya" }, {}),
  ).rejects.toThrow("CHORDS_BOT_ASSIGNMENT_INVALID");
});

test("a pet that is not in the library is refused and nothing is written", async () => {
  const f = fixture();
  await expect(
    tools(f.port, "owner")
      .get("set_bot_pet")!
      .handler({ agentId: "agent-a", petId: "missing-pet" }, {}),
  ).rejects.toThrow("CHORDS_BOT_ASSIGNMENT_INVALID");
  expect(f.store.write).not.toHaveBeenCalled();
});

test("an unreadable library fails closed with its own code", async () => {
  const f = fixture({ libraryDown: true });
  await expect(
    tools(f.port, "owner")
      .get("set_bot_pet")!
      .handler({ agentId: "agent-a", petId: "yoimiya" }, {}),
  ).rejects.toThrow("SONG_PETS_UNAVAILABLE");
  expect(f.store.write).not.toHaveBeenCalled();
});

test("petId null clears the pet without consulting the library", async () => {
  const f = fixture();
  const owner = tools(f.port, "owner");
  await owner.get("set_bot_pet")!.handler({ agentId: "agent-a", petId: "yoimiya" }, {});
  f.pets.execute.mockClear();
  const result = await owner.get("set_bot_pet")!.handler({ agentId: "agent-a", petId: null }, {});
  expect(f.pets.execute).not.toHaveBeenCalled();
  expect(result.structuredContent).toMatchObject({ petId: null, petName: null, mascot: null });
  expect(f.current().bots.find((bot) => bot.id === "dot-a")).not.toHaveProperty("mascot");
});

test("an invalid pet id and unknown keys are rejected before any read", async () => {
  const f = fixture();
  const owner = tools(f.port, "owner").get("set_bot_pet")!;
  await expect(owner.handler({ agentId: "agent-a", petId: "../escape" }, {})).rejects.toThrow(
    "CHORDS_BOT_ASSIGNMENT_INVALID",
  );
  await expect(
    owner.handler({ agentId: "agent-a", petId: "yoimiya", spaceId: "x" }, {}),
  ).rejects.toThrow("CHORDS_BOT_ASSIGNMENT_INVALID");
  expect(f.pets.execute).not.toHaveBeenCalled();
  expect(f.store.write).not.toHaveBeenCalled();
});

test("a caller that loses authority is denied", async () => {
  const f = fixture();
  f.authorize.mockResolvedValue(false);
  await expect(
    tools(f.port, "owner")
      .get("set_bot_pet")!
      .handler({ agentId: "agent-a", petId: "yoimiya" }, {}),
  ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
  expect(f.store.write).not.toHaveBeenCalled();
});
