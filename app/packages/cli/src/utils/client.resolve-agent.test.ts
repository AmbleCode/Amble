import { expect, test, vi } from "vitest";
import { resolveAgentId } from "./client.js";
import { runArchiveCommand } from "../commands/agent/archive.js";
import { runDetachCommand } from "../commands/agent/detach.js";
import { runReloadCommand } from "../commands/agent/reload.js";

const client = vi.hoisted(() => ({
  fetchAgents: vi.fn(),
  // An ambiguous name is then looked up on the host, which refuses it; nothing is found.
  fetchAgent: vi.fn(async () => null),
  archiveAgent: vi.fn(),
  detachAgent: vi.fn(),
  refreshAgent: vi.fn(),
  close: vi.fn(async () => {}),
}));
vi.mock("./client.js", async (original) => ({
  ...(await original<typeof import("./client.js")>()),
  connectToDaemon: async () => client,
}));

const agents = [
  { id: "abc-1", title: "First task" },
  { id: "abc-2", title: "Second task" },
];

test("ambiguous prefixes and titles never select by inventory order", () => {
  for (const inventory of [agents, [...agents].toReversed()]) {
    expect(resolveAgentId("abc", inventory)).toBeNull();
    expect(resolveAgentId("task", inventory)).toBeNull();
    expect(resolveAgentId("abc-1", inventory)).toBe("abc-1");
    expect(resolveAgentId("FIRST TASK", inventory)).toBe("abc-1");
    expect(resolveAgentId("second", inventory)).toBe("abc-2");
  }
});

test.each([runArchiveCommand, runDetachCommand, runReloadCommand])(
  "ambiguous input fails before a CLI mutation",
  async (command) => {
    client.fetchAgents.mockResolvedValue({ entries: agents.map((agent) => ({ agent })) });
    await expect(command("abc", {} as never, {} as never)).rejects.toMatchObject({
      code: "AGENT_NOT_FOUND",
    });
    expect(client.archiveAgent).not.toHaveBeenCalled();
    expect(client.detachAgent).not.toHaveBeenCalled();
    expect(client.refreshAgent).not.toHaveBeenCalled();
  },
);
