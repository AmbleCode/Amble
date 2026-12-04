import { describe, expect, it, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import {
  CHORDS_MEMORY_SCOPE_PREFIX,
  chordsMemoryScopeKey,
  createChordsMemoryBinding,
  type ChordsBotRecord,
  type ChordsMemoryBindingDeps,
} from "./index.js";

const labels = {
  [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId: "writer",
    name: "Writer",
    instructions: "Write drafts.",
    createdAt: 1,
  }),
};

function bot(patch: Partial<ChordsBotRecord> = {}): ChordsBotRecord {
  return {
    id: "agent",
    labels,
    archived: false,
    internal: false,
    workspaceId: "ws-1",
    cwd: "/bots/ws-1",
    ...patch,
  };
}

function deps(patch: Partial<ChordsMemoryBindingDeps> = {}) {
  const agents = new Map<string, ChordsBotRecord>([["agent", bot()]]);
  const placements = new Map<string, { cwd: string; archivedAt?: string | null }>([
    ["ws-1", { cwd: "/bots/ws-1" }],
  ]);
  const value: ChordsMemoryBindingDeps = {
    readAgent: async (id) => agents.get(id) ?? null,
    capturePlacement: async (workspaceId) => {
      const record = placements.get(workspaceId);
      if (!record) throw new Error("missing");
      return { record, assertCurrent: () => undefined };
    },
    authorizeAgent: async () => true,
    sessionIdOf: () => "session",
    readMessageRevision: async () => null,
    ...patch,
  };
  return { value, agents, placements };
}

describe("Bot memory scope", () => {
  it("keys memory by the Bot's own workspace, never a user project id", async () => {
    expect(chordsMemoryScopeKey("ws-1")).toBe("chords-ws:ws-1");
    expect(CHORDS_MEMORY_SCOPE_PREFIX).toBe("chords-ws:");
    const binding = createChordsMemoryBinding(deps().value)!;
    expect(await binding.resolveBot("agent")).toEqual({
      projectId: "chords-ws:ws-1",
      ownerId: "owner",
    });
  });

  it("stays off when the host cannot prove where a Bot lives", () => {
    expect(createChordsMemoryBinding({ ...deps().value, capturePlacement: undefined })).toBe(
      undefined,
    );
  });

  it("binds only a live, labelled, placed Bot whose folder matches the registry", async () => {
    const cases: Array<[string, (setup: ReturnType<typeof deps>) => void]> = [
      ["unknown agent", (setup) => setup.agents.clear()],
      ["archived", (setup) => setup.agents.set("agent", bot({ archived: true }))],
      ["internal", (setup) => setup.agents.set("agent", bot({ internal: true }))],
      ["no workspace", (setup) => setup.agents.set("agent", bot({ workspaceId: null }))],
      ["no Bot label", (setup) => setup.agents.set("agent", bot({ labels: {} }))],
      ["a different id", (setup) => setup.agents.set("agent", bot({ id: "someone-else" }))],
      [
        "archived folder",
        (setup) => setup.placements.set("ws-1", { cwd: "/bots/ws-1", archivedAt: "x" }),
      ],
      ["moved folder", (setup) => setup.placements.set("ws-1", { cwd: "/elsewhere" })],
      ["unplaced", (setup) => setup.placements.clear()],
    ];
    for (const [name, change] of cases) {
      const setup = deps();
      change(setup);
      const binding = createChordsMemoryBinding(setup.value)!;
      expect(await binding.resolveBot("agent"), name).toBeNull();
      expect(await binding.resolveSessionId("agent"), name).toBeNull();
    }
  });

  it("never takes the scope from the Bot: authority checks the host's own binding", async () => {
    const authorizeAgent = vi.fn(async () => true);
    const binding = createChordsMemoryBinding(deps({ authorizeAgent }).value)!;
    // A Bot naming another scope, or a user project, is refused before authority is asked.
    expect(await binding.authorizeBot("agent", "chords-ws:ws-2")).toBe(false);
    expect(await binding.authorizeBot("agent", "user-project-1")).toBe(false);
    expect(authorizeAgent).not.toHaveBeenCalled();
    expect(await binding.authorizeBot("agent", "chords-ws:ws-1")).toBe(true);
    authorizeAgent.mockResolvedValueOnce(false);
    expect(await binding.authorizeBot("agent", "chords-ws:ws-1")).toBe(false);
  });

  it("retires every access once the daemon stops", async () => {
    const controller = new AbortController();
    const binding = createChordsMemoryBinding(deps({ signal: controller.signal }).value)!;
    expect(await binding.resolveBot("agent")).not.toBeNull();
    controller.abort();
    expect(await binding.resolveBot("agent")).toBeNull();
  });

  it("keeps memory off until the Memory owner is bound", async () => {
    const binding = createChordsMemoryBinding(deps().value)!;
    expect(await binding.memoryEnabled("chords-ws:ws-1")).toBe(false);
  });
});
