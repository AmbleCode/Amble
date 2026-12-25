// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import {
  AgentSideConnection,
  ClientSideConnection,
  PROTOCOL_VERSION,
  ndJsonStream,
  type Agent,
} from "@agentclientprotocol/sdk";
import { expect, test, vi } from "vitest";
import { prepareGrokInstructions } from "../../../features/providers/provider-instruction-delivery/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { ACPAgentSession, type SpawnedACPProcess } from "./acp-agent.js";

function memoryPipe() {
  let controller!: TransformStreamDefaultController<Uint8Array>;
  const stream = new TransformStream<Uint8Array, Uint8Array>({
    start(value) {
      controller = value;
    },
  });
  return { stream, close: () => controller.terminate() };
}

function inertChild(): ChildProcessWithoutNullStreams {
  return Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  }) as ChildProcessWithoutNullStreams;
}

const BOT_SYSTEM_PROMPT = "You are an Amble Bot. Review the inbox and report findings.";
const HOST_PROMPT = "HOST_POLICY: use only permitted Amble tools.";

test.each(["new", "loaded", "resumed"] as const)(
  "Grok %s session delivers Bot guidance via session _meta.rules and injects the exact Amble MCP server",
  async (kind) => {
    const requests: Array<{ method: string; params: unknown }> = [];
    const clientToAgent = memoryPipe();
    const agentToClient = memoryPipe();
    const agent: Agent = {
      async initialize(params) {
        requests.push({ method: "initialize", params });
        return {
          protocolVersion: PROTOCOL_VERSION,
          agentCapabilities:
            kind === "loaded"
              ? { loadSession: true, mcpCapabilities: { http: true } }
              : kind === "resumed"
                ? { sessionCapabilities: { resume: {} }, mcpCapabilities: { http: true } }
                : { mcpCapabilities: { http: true } },
        };
      },
      async newSession(params) {
        requests.push({ method: "session/new", params });
        return { sessionId: "grok-qualification-session" };
      },
      async loadSession(params) {
        requests.push({ method: "session/load", params });
        return {};
      },
      async unstable_resumeSession(params) {
        requests.push({ method: "session/resume", params });
        return {};
      },
      async prompt(params) {
        requests.push({ method: "session/prompt", params });
        return { stopReason: "end_turn" };
      },
      async authenticate() {
        throw new Error("Qualification must never authenticate a provider");
      },
      async cancel() {},
    };
    const agentConnection = new AgentSideConnection(
      () => agent,
      ndJsonStream(agentToClient.stream.writable, clientToAgent.stream.readable),
    );
    const connection = new ClientSideConnection(
      () => ({
        async requestPermission() {
          return { outcome: { outcome: "cancelled" } };
        },
        async sessionUpdate() {},
      }),
      ndJsonStream(clientToAgent.stream.writable, agentToClient.stream.readable),
    );
    const child = inertChild();
    const terminateProcess = vi.fn(async () => "terminated" as const);
    const session = new ACPAgentSession(
      {
        provider: "grok",
        cwd: "/qualification/no-project-files",
        systemPrompt: BOT_SYSTEM_PROMPT,
        daemonAppendSystemPrompt: HOST_PROMPT,
        mcpServers: {
          amble: {
            type: "http",
            url: "http://127.0.0.1:6767/_internal/mcp/agents?callerAgentId=bot-1",
            headers: { Authorization: "Bearer bot-capability" },
          },
          local: {
            type: "stdio",
            command: "node",
            args: ["mcp.js"],
            env: { KEY: "value" },
          },
        },
      },
      {
        provider: "grok",
        logger: createTestLogger(),
        defaultCommand: ["never-launch-provider"],
        defaultModes: [],
        prepareInstructions: prepareGrokInstructions({ commandIsNative: true }),
        terminateProcess,
        capabilities: {
          supportsStreaming: true,
          supportsSessionPersistence: true,
          supportsDynamicModes: true,
          supportsMcpServers: true,
          supportsReasoningStream: true,
          supportsToolInvocations: true,
        },
        ...(kind === "new"
          ? {}
          : {
              handle: { provider: "grok", sessionId: "grok-qualification-session" },
            }),
      },
    );
    const spawnProcess = vi.fn(
      async (): Promise<SpawnedACPProcess> => ({
        child,
        connection,
        initialize: await connection.initialize({ protocolVersion: PROTOCOL_VERSION }),
      }),
    );
    Object.defineProperty(session, "spawnProcess", { value: spawnProcess });
    let completed = 0;
    session.subscribe((event) => {
      if (event.type === "turn_completed") completed += 1;
    });
    try {
      if (kind === "new") await session.initializeNewSession();
      else await session.initializeResumedSession();
      for (const [index, text] of ["First user request", "Second user request"].entries()) {
        await session.startTurn(text);
        await vi.waitFor(() => expect(completed).toBe(index + 1));
      }
      expect(spawnProcess).toHaveBeenCalledTimes(1);
      const sessionMethod =
        kind === "new" ? "session/new" : kind === "loaded" ? "session/load" : "session/resume";
      expect(requests.map(({ method }) => method)).toEqual([
        "initialize",
        sessionMethod,
        "session/prompt",
        "session/prompt",
      ]);
      expect(requests[1]?.params).toEqual({
        cwd: "/qualification/no-project-files",
        mcpServers: [
          {
            type: "http",
            name: "amble",
            url: "http://127.0.0.1:6767/_internal/mcp/agents?callerAgentId=bot-1",
            headers: [{ name: "Authorization", value: "Bearer bot-capability" }],
          },
          {
            name: "local",
            command: "node",
            args: ["mcp.js"],
            env: [{ name: "KEY", value: "value" }],
          },
        ],
        _meta: { rules: `${BOT_SYSTEM_PROMPT}\n\n${HOST_PROMPT}` },
        ...(kind === "new" ? {} : { sessionId: "grok-qualification-session" }),
      });
      expect(requests.slice(2).map(({ params }) => params)).toEqual(
        ["First user request", "Second user request"].map((text) => ({
          sessionId: "grok-qualification-session",
          messageId: expect.any(String),
          prompt: [{ type: "text", text }],
        })),
      );
      const actualWireRequests = JSON.stringify(requests);
      expect(actualWireRequests).not.toContain("First user request\n\n" + BOT_SYSTEM_PROMPT);
      const runtime = await session.getRuntimeInfo();
      expect(runtime.extra?.["amble.instructionDelivery"]).toMatchObject({
        channel: "native-session-meta",
        status: "configured",
        nativeConsumption: "unverified",
        sameTurnCompaction: "unverified",
      });
    } finally {
      await session.close();
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
      clientToAgent.close();
      agentToClient.close();
      await Promise.all([connection.closed, agentConnection.closed]);
    }
    expect(terminateProcess).toHaveBeenCalledTimes(1);
  },
);

test("generic ACP sessions without a qualified channel still omit _meta", async () => {
  const requests: Array<{ method: string; params: unknown }> = [];
  const clientToAgent = memoryPipe();
  const agentToClient = memoryPipe();
  const agent: Agent = {
    async initialize() {
      return { protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} };
    },
    async newSession(params) {
      requests.push({ method: "session/new", params });
      return { sessionId: "generic-session" };
    },
    async prompt() {
      return { stopReason: "end_turn" };
    },
    async authenticate() {},
    async cancel() {},
  };
  const agentConnection = new AgentSideConnection(
    () => agent,
    ndJsonStream(agentToClient.stream.writable, clientToAgent.stream.readable),
  );
  const connection = new ClientSideConnection(
    () => ({
      async requestPermission() {
        return { outcome: { outcome: "cancelled" } };
      },
      async sessionUpdate() {},
    }),
    ndJsonStream(clientToAgent.stream.writable, agentToClient.stream.readable),
  );
  const child = inertChild();
  const session = new ACPAgentSession(
    {
      provider: "grok",
      cwd: "/qualification/no-project-files",
      systemPrompt: BOT_SYSTEM_PROMPT,
      mcpServers: { amble: { type: "http", url: "http://127.0.0.1:6767/_internal/mcp/agents" } },
    },
    {
      provider: "grok",
      logger: createTestLogger(),
      defaultCommand: ["never-launch-provider"],
      defaultModes: [],
      prepareInstructions: prepareGrokInstructions({ commandIsNative: false }),
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: true,
        supportsMcpServers: true,
        supportsReasoningStream: true,
        supportsToolInvocations: true,
      },
    },
  );
  Object.defineProperty(session, "spawnProcess", {
    value: async (): Promise<SpawnedACPProcess> => ({
      child,
      connection,
      initialize: await connection.initialize({ protocolVersion: PROTOCOL_VERSION }),
    }),
  });
  try {
    await session.initializeNewSession();
    expect(requests[0]?.params).toEqual({
      cwd: "/qualification/no-project-files",
      mcpServers: [
        {
          type: "http",
          name: "amble",
          url: "http://127.0.0.1:6767/_internal/mcp/agents",
          headers: [],
        },
      ],
    });
    expect(JSON.stringify(requests[0]?.params)).not.toContain(BOT_SYSTEM_PROMPT);
  } finally {
    await session.close();
    child.stdin.destroy();
    child.stdout.destroy();
    child.stderr.destroy();
    clientToAgent.close();
    agentToClient.close();
    await Promise.all([connection.closed, agentConnection.closed]);
  }
});
