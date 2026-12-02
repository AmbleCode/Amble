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

// Qualification as of ACP SDK 0.17.1: prepared instructions are currently absent.
// Replace these negative assertions with delivery assertions when a supported
// instruction channel is implemented; this is a known gap, not desired behavior.
test.each(["new", "loaded"] as const)(
  "current ACP instruction limitation: %s session omits prepared instructions from actual requests",
  async (kind) => {
    const requests: Array<{ method: string; params: unknown }> = [];
    const clientToAgent = memoryPipe();
    const agentToClient = memoryPipe();
    const agent: Agent = {
      async initialize(params) {
        requests.push({ method: "initialize", params });
        return { protocolVersion: PROTOCOL_VERSION, agentCapabilities: { loadSession: true } };
      },
      async newSession(params) {
        requests.push({ method: "session/new", params });
        return { sessionId: "qualification-session" };
      },
      async loadSession(params) {
        requests.push({ method: "session/load", params });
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
    const systemPrompt = `QUALIFICATION_PROJECT_INSTRUCTIONS_${kind}`;
    const daemonAppendSystemPrompt = `QUALIFICATION_DAEMON_INSTRUCTIONS_${kind}`;
    const session = new ACPAgentSession(
      {
        provider: "claude-acp",
        cwd: "/qualification/no-filesystem-access",
        systemPrompt,
        daemonAppendSystemPrompt,
        mcpServers: {
          fixture: { type: "stdio", command: "never-launch-mcp", args: ["fixture"] },
        },
      },
      {
        provider: "claude-acp",
        logger: createTestLogger(),
        defaultCommand: ["never-launch-provider"],
        defaultModes: [],
        terminateProcess,
        capabilities: {
          supportsStreaming: true,
          supportsSessionPersistence: true,
          supportsDynamicModes: true,
          supportsMcpServers: true,
          supportsReasoningStream: true,
          supportsToolInvocations: true,
        },
        ...(kind === "loaded"
          ? { handle: { provider: "claude-acp", sessionId: "qualification-session" } }
          : {}),
      },
    );
    // Replace the launch boundary before either initialization path. The real
    // SDK still serializes and validates every request over in-memory NDJSON.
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
      for (const text of ["First user request", "Second user request"]) {
        const expectedCompleted = completed + 1;
        await session.startTurn(text);
        await vi.waitFor(() => expect(completed).toBe(expectedCompleted));
      }
      expect(spawnProcess).toHaveBeenCalledTimes(1);
      expect(requests.map(({ method }) => method)).toEqual([
        "initialize",
        kind === "new" ? "session/new" : "session/load",
        "session/prompt",
        "session/prompt",
      ]);
      expect(requests[1]?.params).toEqual({
        cwd: "/qualification/no-filesystem-access",
        mcpServers: [{ name: "fixture", command: "never-launch-mcp", args: ["fixture"], env: [] }],
        ...(kind === "loaded" ? { sessionId: "qualification-session" } : {}),
      });
      expect(requests.slice(2).map(({ params }) => params)).toEqual(
        ["First user request", "Second user request"].map((text) => ({
          sessionId: "qualification-session",
          messageId: expect.any(String),
          prompt: [{ type: "text", text }],
        })),
      );
      const actualWireRequests = JSON.stringify(requests);
      expect(actualWireRequests).not.toContain(systemPrompt);
      expect(actualWireRequests).not.toContain(daemonAppendSystemPrompt);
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
