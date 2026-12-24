import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough, Readable, Writable } from "node:stream";
import {
  AgentSideConnection,
  PROTOCOL_VERSION,
  ndJsonStream,
  type Agent,
} from "@agentclientprotocol/sdk";
import { afterEach, expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import * as spawnUtils from "../../../utils/spawn.js";
import * as treeKill from "../../../utils/tree-kill.js";
import * as launchConfig from "../provider-launch-config.js";
import { CopilotACPAgentClient } from "./copilot-acp-agent.js";
import { copilotHomeKey } from "./copilot/index.js";
import type { AgentSession, AgentStreamEvent } from "../agent-sdk-types.js";
import { ACPAgentSession } from "./acp-agent.js";
import {
  prepareAgyInstructions,
  prepareCopilotInstructions,
} from "../../../features/providers/provider-instruction-delivery/index.js";
import { GenericACPAgentClient } from "./generic-acp-agent.js";

afterEach(() => vi.restoreAllMocks());

function fixture(loadSession = true, failInitialize = false) {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null,
    signalCode: null,
    kill: () => true,
  }) as ChildProcessWithoutNullStreams;
  const requests: Array<{ method: string; params: unknown }> = [];
  const agent: Agent = {
    async initialize(params) {
      requests.push({ method: "initialize", params });
      if (failInitialize) throw new Error("Fixture initialize failure");
      return {
        protocolVersion: PROTOCOL_VERSION,
        agentCapabilities: {
          loadSession,
          sessionCapabilities: { resume: {} },
        },
      };
    },
    async newSession(params) {
      requests.push({ method: "session/new", params });
      return { sessionId: "native-session" };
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
      throw new Error("Never authenticate a provider in source qualification");
    },
    async cancel() {},
  };
  const connection = new AgentSideConnection(
    () => agent,
    ndJsonStream(Writable.toWeb(child.stdout), Readable.toWeb(child.stdin)),
  );
  vi.spyOn(spawnUtils, "spawnProcess").mockReturnValue(child);
  vi.spyOn(launchConfig, "checkProviderLaunchAvailable").mockResolvedValue({
    available: true,
    resolvedPath: "fixture-only",
  });
  const terminate = vi.spyOn(treeKill, "terminateWithTreeKill").mockImplementation(async () => {
    await Promise.all(
      [child.stdin, child.stdout, child.stderr].map(
        (stream) =>
          new Promise<void>((resolve) => {
            if (stream.closed) return resolve();
            stream.once("close", resolve);
            stream.destroy();
          }),
      ),
    );
    child.exitCode = 0;
    child.emit("close", 0, null);
    return "terminated";
  });
  return { child, connection, requests, terminate };
}

function instructionDirectory() {
  const options = vi.mocked(spawnUtils.spawnProcess).mock.calls.at(-1)![2]!;
  return String(options.envOverlay!.COPILOT_CUSTOM_INSTRUCTIONS_DIRS).split(",").at(-1)!;
}

test.each(["new", "loaded", "no-history"] as const)(
  "generic ACP %s appends the AGY hook args after the configured args and cleans up",
  async (kind) => {
    const harness = fixture();
    const prepare = vi.fn(prepareAgyInstructions({ commandIsNative: true }));
    const context = kind === "no-history" ? undefined : "SAVED_ACCOUNT_HISTORY";
    const client = new GenericACPAgentClient({
      logger: createTestLogger(),
      command: ["agy", "acp", "--app_data_dir", "antigravity-amble"],
      prepareInstructions: prepare,
      waitForInitialCommands: false,
    });
    const config = {
      provider: "acp",
      cwd: process.cwd(),
      accountForkContext: context,
      systemPrompt: "PROJECT_POLICY",
      daemonAppendSystemPrompt: "HOST_POLICY",
    };
    let session: AgentSession | undefined;
    let directory: string | undefined;
    try {
      session =
        kind === "loaded"
          ? await client.resumeSession({ provider: "acp", sessionId: "native-session" }, config)
          : await client.createSession(config);
      expect(prepare).toHaveBeenCalledWith(
        expect.objectContaining({ accountForkContext: context }),
      );
      const launch = vi.mocked(spawnUtils.spawnProcess).mock.calls[0]!;
      const expectedArgs = ["acp", "--app_data_dir", "antigravity-amble"];
      if (kind !== "no-history") {
        directory = launch[1]![4]!;
        expectedArgs.push("--add-dir", directory);
        expect(await readFile(path.join(directory, "AGENTS.md"), "utf8")).toBe(context);
        expect(await readFile(path.join(directory, "history.md"), "utf8")).toBe(context);
      }
      expect(launch[1]).toEqual(expectedArgs);
      expect((await session.getRuntimeInfo()).extra?.["amble.instructionDelivery"]).toMatchObject({
        channel: kind === "no-history" ? "unsupported" : "native-custom-instruction-directory",
      });
      expect(JSON.stringify(harness.requests)).not.toContain("SAVED_ACCOUNT_HISTORY");
      expect(JSON.stringify(harness.requests)).not.toContain("HOST_POLICY");
    } finally {
      await session?.close();
      await harness.connection.closed;
    }
    if (directory) await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
  },
);

test.each(["new", "loaded", "resumed"] as const)(
  "Copilot %s uses native instruction directory while ACP prompts, MCP and account owners stay exact",
  async (kind) => {
    const harness = fixture(kind !== "resumed");
    const home = path.resolve("fixture-selected-account");
    const runtimeSettings = {
      env: { COPILOT_CUSTOM_INSTRUCTIONS_DIRS: "saved-a,saved-b", COPILOT_HOME: "wrong-account" },
    };
    const client = new CopilotACPAgentClient({
      logger: createTestLogger(),
      runtimeSettings,
      selectedAccountHome: home,
      continuationResolver: async () => ({ home, path: "fixture-native-history" }),
    });
    const config = {
      provider: "copilot",
      cwd: process.cwd(),
      systemPrompt: "PROJECT_POLICY",
      daemonAppendSystemPrompt: "HOST_POLICY\nAMBLE_TOOLS_RUNTIME_MAP",
      mcpServers: {
        fixture: { type: "stdio" as const, command: "never-run-mcp", args: ["exact"] },
      },
    };
    let session: AgentSession | undefined;
    let directory: string | undefined;
    try {
      session =
        kind === "new"
          ? await client.createSession(config)
          : await client.resumeSession(
              {
                provider: "copilot",
                sessionId: "native-session",
                metadata: { copilotHomeKey: copilotHomeKey(home) },
              },
              config,
            );
      directory = instructionDirectory();
      expect(await readFile(path.join(directory, "AGENTS.md"), "utf8")).toBe(
        "PROJECT_POLICY\n\nHOST_POLICY\nAMBLE_TOOLS_RUNTIME_MAP",
      );
      const launch = vi.mocked(spawnUtils.spawnProcess).mock.calls[0]!;
      expect(launch[1]).toEqual(["--acp"]);
      expect(launch[2]!.envOverlay).toMatchObject({
        COPILOT_HOME: home,
        COPILOT_CUSTOM_INSTRUCTIONS_DIRS: `saved-a,saved-b,${directory}`,
        COPILOT_GITHUB_TOKEN: "",
        GH_TOKEN: "",
        GITHUB_TOKEN: "",
      });
      const expectedSessionMethods = {
        new: "session/new",
        loaded: "session/load",
        resumed: "session/resume",
      } as const;
      expect(harness.requests[1]).toEqual({
        method: expectedSessionMethods[kind],
        params: {
          cwd: process.cwd(),
          mcpServers: [{ name: "fixture", command: "never-run-mcp", args: ["exact"], env: [] }],
          ...(kind === "new" ? {} : { sessionId: "native-session" }),
        },
      });
      let completed = 0;
      session.subscribe((event) => {
        if (event.type === "turn_completed") completed++;
      });
      for (const [index, text] of ["First user request", "Second user request"].entries()) {
        await session.startTurn(text);
        await vi.waitFor(() => expect(completed).toBe(index + 1));
      }
      expect(harness.requests.slice(2).map(({ params }) => params)).toEqual(
        ["First user request", "Second user request"].map((text) => ({
          sessionId: "native-session",
          messageId: expect.any(String),
          prompt: [{ type: "text", text }],
        })),
      );
      expect(JSON.stringify(harness.requests)).not.toContain("HOST_POLICY");
      const runtime = await session.getRuntimeInfo();
      expect(runtime.extra?.["amble.instructionDelivery"]).toMatchObject({
        channel: "native-custom-instruction-directory",
        nativeConsumption: "unverified",
        sameTurnCompaction: "unverified",
      });
      expect(JSON.stringify(session.describePersistence())).not.toContain(directory);
      expect(JSON.stringify(runtime)).not.toContain(directory);

      // The native instruction file is guidance, not a permission grant.
      const events: AgentStreamEvent[] = [];
      session.subscribe((event) => events.push(event));
      const pending = harness.connection.requestPermission({
        sessionId: "native-session",
        toolCall: {
          toolCallId: "unapproved-publish",
          title: "Publish",
          kind: "execute",
        },
        options: [
          { optionId: "allow", name: "Allow", kind: "allow_once" },
          { optionId: "deny", name: "Deny", kind: "reject_once" },
        ],
      });
      await vi.waitFor(() =>
        expect(events.some((event) => event.type === "permission_requested")).toBe(true),
      );
      const permissionEvent = events.find((event) => event.type === "permission_requested")!;
      if (permissionEvent.type !== "permission_requested")
        throw new Error("Missing permission event");
      await session.respondToPermission(permissionEvent.request.id, { behavior: "deny" });
      expect(await pending).toEqual({ outcome: { outcome: "selected", optionId: "deny" } });
    } finally {
      if (session) await Promise.all([session.close(), session.close()]);
      await session?.close();
      await harness.connection.closed;
    }
    expect(harness.terminate).toHaveBeenCalledTimes(1);
    await expect(access(directory!)).rejects.toMatchObject({ code: "ENOENT" });
  },
);

test("failed ACP initialization cleans files after process streams close", async () => {
  const harness = fixture(true, true);
  const client = new CopilotACPAgentClient({ logger: createTestLogger() });
  await expect(
    client.createSession({
      provider: "copilot",
      cwd: process.cwd(),
      systemPrompt: "PROJECT_POLICY",
    }),
  ).rejects.toThrow("Fixture initialize failure");
  const directory = instructionDirectory();
  expect(harness.terminate).toHaveBeenCalledTimes(1);
  await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
  await harness.connection.closed;
});

test("shutdown timeout retains native instruction files and a later close retries cleanup", async () => {
  const harness = fixture();
  const client = new CopilotACPAgentClient({ logger: createTestLogger() });
  const session = await client.createSession({
    provider: "copilot",
    cwd: process.cwd(),
    systemPrompt: "PROJECT_POLICY",
  });
  const directory = instructionDirectory();
  harness.terminate.mockResolvedValueOnce("kill-timeout");
  try {
    await expect(session.close()).rejects.toThrow("PROVIDER_INSTRUCTIONS_SHUTDOWN_PENDING");
    expect(await readFile(path.join(directory, "AGENTS.md"), "utf8")).toBe("PROJECT_POLICY");
  } finally {
    await session.close();
    await session.close();
    await harness.connection.closed;
  }
  await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
  expect(harness.terminate).toHaveBeenCalledTimes(2);
});

test("failed initialization retains cleanup ownership through kill timeout until actual process close", async () => {
  const harness = fixture(true, true);
  const finishClose = harness.terminate.getMockImplementation()!;
  harness.terminate.mockResolvedValueOnce("kill-timeout");
  const client = new CopilotACPAgentClient({ logger: createTestLogger() });
  await expect(
    client.createSession({
      provider: "copilot",
      cwd: process.cwd(),
      systemPrompt: "PROJECT_POLICY",
    }),
  ).rejects.toThrow("Fixture initialize failure");
  const directory = instructionDirectory();
  expect(await readFile(path.join(directory, "AGENTS.md"), "utf8")).toBe("PROJECT_POLICY");
  // The failed create never returned its ACPAgentSession. Its close observer
  // remains the cleanup owner after the process and streams eventually close.
  await finishClose(harness.child, { gracefulTimeoutMs: 0 });
  await harness.connection.closed;
  await vi.waitFor(async () =>
    expect(
      await access(directory).then(
        () => true,
        () => false,
      ),
    ).toBe(false),
  );
});

test("resource disposal failure after actual process close does not poison a later close retry", async () => {
  const harness = fixture();
  const native = prepareCopilotInstructions({ commandIsNative: true, args: [] });
  let rejectFirst!: (error: Error) => void;
  let resourceDispose!: () => Promise<void>;
  const dispose = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectFirst = reject;
        }),
    )
    .mockImplementation(() => resourceDispose());
  const session = new ACPAgentSession(
    { provider: "copilot", cwd: process.cwd(), systemPrompt: "PROJECT_POLICY" },
    {
      provider: "copilot",
      logger: createTestLogger(),
      defaultCommand: ["fixture-only"],
      defaultModes: [],
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: false,
        supportsMcpServers: true,
        supportsReasoningStream: true,
        supportsToolInvocations: true,
      },
      prepareInstructions: async (input) => {
        const prepared = await native(input);
        resourceDispose = prepared.dispose;
        return { ...prepared, dispose };
      },
    },
  );
  await session.initializeNewSession();
  const directory = instructionDirectory();
  const closing = session.close();
  await vi.waitFor(() => expect(dispose).toHaveBeenCalledTimes(1));
  rejectFirst(new Error("PROVIDER_INSTRUCTIONS_CLEANUP_FAILED: Retry closing"));
  await expect(closing).rejects.toThrow("PROVIDER_INSTRUCTIONS_CLEANUP_FAILED");
  expect(await readFile(path.join(directory, "AGENTS.md"), "utf8")).toBe("PROJECT_POLICY");
  await session.close();
  await harness.connection.closed;
  await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
  expect(dispose).toHaveBeenCalledTimes(2);
});
