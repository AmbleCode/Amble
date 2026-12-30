import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { describe, expect, it, vi } from "vitest";
import { createTempDir } from "../../../../test-utils/temp-dir.js";
import { createBotComputerEraseHost, type BotComputerEraseHostDeps } from "./host.js";

const labels = (dotId: string) => ({
  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: "Bot",
    instructions: "Help.",
    createdAt: 0,
  }),
});

async function setup() {
  const home = await createTempDir("bot-erase-host-");
  const agent = (id: string, more: object = {}) => ({ id, cwd: home, labels: {}, ...more });
  const closed: string[] = [];
  const admission = {
    assertRunning: vi.fn(async () => {}),
    prepare: vi.fn(async (_id: string, _token: string, prompt: unknown) => prompt),
  };
  const deps = {
    serverId: "host",
    paseoHome: home,
    agentStorage: {
      listAll: async () => [
        agent("labelled", { labels: labels("a") }),
        agent("chat"),
        agent("enrolled"),
        agent("other", { labels: labels("b") }),
        agent("elsewhere"),
      ],
    },
    agentManager: {
      listAgents: () => [],
      getAgent: (id: string) =>
        ["labelled", "other"].includes(id) ? { labels: labels(id === "other" ? "b" : "a") } : null,
      cancelAgentRun: async () => true,
      closeAgent: async (id: string) => void closed.push(id),
      hasInFlightRun: () => false,
    },
    terminalManager: {
      getTerminals: async () => [],
      killTerminalAndWait: async () => {},
    },
    document: async () => ({
      bots: [{ id: "a" }],
      chats: [{ dotId: "a", serverId: "host", agentId: "chat" }],
    }),
    enrolledDotId: async (id: string) => (id === "enrolled" ? "a" : null),
    audit: { startRun: async () => "run", failRun: async () => {} },
  } as unknown as BotComputerEraseHostDeps;
  const host = createBotComputerEraseHost(deps);
  const erase = () =>
    host.service.execute(
      { current: () => true },
      { action: "erase", serverId: "host", dotId: "a" },
    );
  return { host, erase, closed, admission };
}

describe("erasing on the host", () => {
  it("ends the running programs of this Bot only", async () => {
    const { erase, closed } = await setup();
    await erase();
    // Only loaded conversations have a program to end.
    expect(closed).toEqual(["labelled"]);
  });

  it("refuses that Bot's new turns while erasing, and no other Bot's", async () => {
    const seen: string[] = [];
    let guard!: ReturnType<Awaited<ReturnType<typeof setup>>["host"]["guard"]>;
    const attempt = async (id: string) => {
      const prepared = guard.prepare(id, "token", "hello", Promise.resolve(), () => true);
      seen.push(
        await prepared.then(
          () => `${id} ran`,
          (error: Error) => `${id} ${error.message}`,
        ),
      );
    };
    const harness = await setup();
    guard = harness.host.guard(harness.admission as never);
    harness.admission.assertRunning.mockClear();
    const running = harness.erase();
    await attempt("labelled");
    await attempt("other");
    await running;
    await attempt("labelled");
    expect(seen).toEqual(["labelled BOT_COMPUTER_ERASE_BUSY", "other ran", "labelled ran"]);
  });
});
