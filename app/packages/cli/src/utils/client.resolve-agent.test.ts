import { expect, test, vi } from "vitest";
import { resolveAgentId } from "./client.js";
import { runArchiveCommand } from "../commands/agent/archive.js";
import { runDetachCommand } from "../commands/agent/detach.js";
import { runReloadCommand } from "../commands/agent/reload.js";

const client = vi.hoisted(() => ({
  fetchAgents: vi.fn(),
  // The host does not match an ambiguous name; the CLI then lists the directory and refuses it.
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

test.each([
  [runArchiveCommand, "ARCHIVE_FAILED"],
  [runDetachCommand, "DETACH_FAILED"],
  [runReloadCommand, "RELOAD_FAILED"],
])(
  "ambiguous input fails before a CLI mutation",
  async (command, code) => {
    client.fetchAgents.mockResolvedValue({ entries: agents.map((agent) => ({ agent })) });
    await expect(command("abc", {} as never, {} as never)).rejects.toMatchObject({
      code,
      message: expect.stringContaining('Agent identifier "abc" is ambiguous (abc-1, abc-2)'),
    });
    expect(client.archiveAgent).not.toHaveBeenCalled();
    expect(client.detachAgent).not.toHaveBeenCalled();
    expect(client.refreshAgent).not.toHaveBeenCalled();
  },
);
