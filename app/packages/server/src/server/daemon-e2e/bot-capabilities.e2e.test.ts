import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test } from "vitest";
import type { BotDocument } from "@getpaseo/protocol/bots";
import { deriveAgentMcpCapability } from "../agent/runtime-mcp-config.js";
import { createDaemonTestContext } from "../test-utils/daemon-test-context.js";
import { createTestAgentClients } from "../test-utils/fake-agent-client.js";

const TIMEOUT = 110_000;
const ON = { research: true, memory: true, connectedApps: true, learning: true };
const draft = {
  title: "Launch research",
  query: "launch",
  brief: "One finding",
  status: "complete",
  limitations: [],
  errorCode: null,
  sources: [{ title: "Source", url: "https://example.com/", excerpt: "Finding" }],
};

/**
 * What the Owner switches on for a Bot must reach a chat that already exists, through the real
 * daemon: the Bot's own tools, the Owner's save, the Space approval and a hand-off inside a turn.
 */
test(
  "a Bot made by an agent gets its Spaces, memories and research, and can hand work over",
  async () => {
    let duringTurn: ((prompt: string) => Promise<void>) | undefined;
    const ctx = await createDaemonTestContext({
      mcpEnabled: true,
      agentClients: createTestAgentClients({
        beforeTurnComplete: async (prompt) => duringTurn?.(JSON.stringify(prompt)),
      }),
    });
    const clients: Client[] = [];
    const connect = async (agentId: string) => {
      const token = ctx.daemon.daemon.agentManager.getMcpAuthToken();
      if (!token) throw new Error("No agent tool token");
      const client = new Client({ name: "bot-capabilities", version: "0" });
      await client.connect(
        new StreamableHTTPClientTransport(
          new URL(
            `http://127.0.0.1:${ctx.daemon.port}/_internal/mcp/agents?callerAgentId=${agentId}`,
          ),
          {
            requestInit: {
              headers: { Authorization: `Bearer ${deriveAgentMcpCapability(token, agentId)}` },
            },
          },
        ),
      );
      clients.push(client);
      return async (name: string, args: Record<string, unknown> = {}) => {
        const result = await client.callTool({ name, arguments: args });
        return {
          refused: result.isError === true,
          text: JSON.stringify(result.content),
          value: result.structuredContent as Record<string, never>,
        };
      };
    };
    const ownerSaves = async (edit: (document: BotDocument) => void) => {
      const current = await ctx.client.bots({ action: "get" });
      if (current.type !== "document") throw new Error("No Bots document");
      const document = structuredClone(current.document);
      edit(document);
      await ctx.client.bots({
        action: "save",
        expectedGeneration: current.generation,
        document,
      });
    };
    const serverId = ctx.client.getLastServerInfoMessage()!.serverId;
    const grantSpaces = async (botId: string, spaceIds: string[]) => {
      const added = spaceIds.at(-1)!;
      await ctx.client.botPages({
        action: "link_space",
        spaceId: added,
        name: added,
        description: "",
      });
      await ownerSaves((document) => {
        document.spaces.push({
          id: added,
          name: added,
          description: "",
          hostBinding: { serverId, spaceId: added },
        });
        const bot = document.bots.find((row) => row.id === botId)!;
        bot.spaceId = spaceIds[0]!;
        bot.authorizedSpaceIds = spaceIds;
      });
      const waiting = await ctx.client.botOwnerApprovals({ action: "list" });
      expect(waiting.approvals).toHaveLength(1);
      await ctx.client.botOwnerApprovals({
        action: "decide",
        approvalId: waiting.approvals[0]!.id,
        decision: "approve",
      });
    };
    try {
      const assistant = await ctx.client.createAgent({
        provider: "claude",
        cwd: ctx.daemon.staticDir,
        modeId: "bypassPermissions",
      });
      const assistantCalls = await connect(assistant.id);
      const makeBot = async (title: string) => {
        const made = await assistantCalls("create_bot", {
          requestId: randomUUID(),
          title,
          instructions: `You are ${title}.`,
          initialPrompt: "Say hello",
          provider: "claude/haiku",
          alwaysOn: false,
        });
        expect(made.refused, made.text).toBe(false);
        const { agentId, descriptor } = made.value as unknown as {
          agentId: string;
          descriptor: { dotId: string; name: string; instructions: string };
        };
        await ctx.client.waitForFinish(agentId, 20_000);
        return { agentId, ...descriptor };
      };
      const writer = await makeBot("Writer");
      const editor = await makeBot("Editor");
      await ownerSaves((document) => {
        for (const bot of [writer, editor])
          document.bots.push({
            id: bot.dotId,
            name: bot.name,
            instructions: bot.instructions,
            spaceId: null,
            ...(bot === writer ? { policy: ON } : {}),
          });
      });
      const asWriter = await connect(writer.agentId);
      expect((await asWriter("recall_bot_memories", { query: "colour" })).refused).toBe(true);

      await ctx.client.bots({ action: "set_capability_defaults", policy: ON });
      await grantSpaces(writer.dotId, ["team"]);
      await expect
        .poll(async () => (await asWriter("recall_bot_memories", { query: "colour" })).refused)
        .toBe(false);
      expect((await asWriter("list_authorized_spaces")).text).toContain("team");
      const page = await asWriter("create_space_page", {
        requestId: randomUUID(),
        spaceId: "team",
        parentId: null,
        title: "Notes",
        content: "First note",
      });
      expect(page.refused, page.text).toBe(false);
      const research = await asWriter("record_bot_research", { requestId: randomUUID(), draft });
      expect(research.refused, research.text).toBe(false);
      await ctx.client.botKnowledge({
        action: "save_memory",
        agentId: writer.agentId,
        memoryId: "colour",
        expectedRevision: 0,
        title: "Colour",
        text: "The colour is teal",
        enabled: true,
      });

      // A second Space must not cost the Bot its memories.
      await grantSpaces(writer.dotId, ["team", "archive"]);
      await expect
        .poll(async () => (await asWriter("recall_bot_memories", { query: "colour" })).text)
        .toContain("teal");
      expect((await asWriter("list_authorized_spaces")).text).toContain("archive");

      // The other Bot's switches were never on.
      const asEditor = await connect(editor.agentId);
      expect((await asEditor("recall_bot_memories", { query: "colour" })).refused).toBe(true);

      // A hand-off counts against the turn it is made in.
      let handed: Awaited<ReturnType<typeof asWriter>> | undefined;
      duringTurn = async (prompt) => {
        if (!prompt.includes("Ask the editor")) return;
        handed = await asWriter("handoff_to_bot", {
          targetAgentId: editor.agentId,
          task: "Check this draft",
        });
      };
      await ctx.client.sendMessage(writer.agentId, "Ask the editor to check the draft");
      await expect.poll(() => handed, { timeout: 15_000 }).toBeDefined();
      expect(handed!.refused, handed!.text).toBe(false);
      expect(handed!.value).toMatchObject({ outcome: "handed_off" });

      // Switching memories off takes them away from the same chat.
      await ownerSaves((document) => {
        document.bots.find((row) => row.id === writer.dotId)!.policy = { ...ON, memory: false };
      });
      await expect
        .poll(async () => (await asWriter("recall_bot_memories", { query: "colour" })).refused)
        .toBe(true);
    } finally {
      duringTurn = undefined;
      await Promise.allSettled(clients.map((client) => client.close()));
      await ctx.cleanup();
    }
  },
  TIMEOUT,
);
