import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AgentSession } from "../../agent-sdk-types.js";
import { answerFromToolPolicy } from "../../tool-policy.js";
import type { AmbleToolCatalog, PaseoToolDefinition, AmbleToolResult } from "../../tools/types.js";
import { retainAmbleToolOutputGuard } from "../../tools/paseo-tool-serialization.js";
import {
  RemoteAgentClient,
  type RemoteAgentCompletionRequest,
  type HarnessChatResult,
} from "./index.js";
import { canonicalRemoteAmbleToolName, createRemoteAmbleTools } from "./amble-tools.js";
import {
  RemoteContextError,
  RemoteContextStore,
} from "../../../../features/models/remote-models/index.js";
import {
  createTempDir,
  createTempDirSync,
  removeTempDir,
  removeTempDirSync,
} from "../../../../test-utils/temp-dir.js";
import { applyToolApprovalRules } from "../../../../features/safety/tool-approval-rules/seam.js";
import { TOOL_RULES_FILE } from "../../../../features/safety/tool-approval-rules/store.js";

const sessions: AgentSession[] = [];
function waitForAbort(signal: AbortSignal): Promise<void> {
  return new Promise<void>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}
afterEach(async () => {
  for (const session of sessions.splice(0)) await session.close();
});
function setup() {
  const handler = vi.fn(async (input: unknown) => ({ content: [], structuredContent: input }));
  const tools = new Map<string, PaseoToolDefinition>(
    Array.from({ length: 65 }, (_, i) => {
      const name = ["create_agents", "list_models"][i] ?? `fixture_${i}`;
      return [
        name,
        { name, description: "Amble operation", inputSchema: { value: z.string() }, handler },
      ];
    }),
  );
  const executeTool = vi.fn(
    async (name: string, input: unknown, context = {}): Promise<AmbleToolResult> => {
      const definition = tools.get(name);
      if (!definition) throw new Error("REMOTE_TOOL_UNSUPPORTED");
      return definition.handler(z.object({ value: z.string() }).strict().parse(input), context);
    },
  );
  const catalog: AmbleToolCatalog = { tools, getTool: (name) => tools.get(name), executeTool };
  const authority = {
    authorize: vi.fn(async () => {}),
    authorizeNativeOwner: vi.fn(async () => {}),
  };
  const source = {
    assertActive: vi.fn(),
    toolDefinitions: () => [],
    executeTool: vi.fn(async () => {
      throw new Error("REMOTE_TOOL_UNSUPPORTED");
    }),
    complete: vi.fn(
      async (
        _request: RemoteAgentCompletionRequest,
        _signal: AbortSignal,
      ): Promise<HarnessChatResult> => ({ text: "done" }),
    ),
  };
  const client = new RemoteAgentClient({
    models: [{ id: "m", provider: "remote-agent", label: "M" }],
    binding: source,
    contextAuthority: authority,
  });
  const launch = { agentId: "agent", workspaceId: "workspace", paseoTools: catalog };
  const adapter = createRemoteAmbleTools({ catalog, authorize: authority.authorizeNativeOwner });
  return { handler, tools, catalog, executeTool, authority, source, client, launch, adapter };
}
const call = (name: string, input: unknown) => ({
  text: "",
  toolCalls: [{ id: "call", name, arguments: JSON.stringify(input) }],
});
async function open(s: ReturnType<typeof setup>, modeId = "auto") {
  const session = await s.client.createSession(
    { provider: s.client.provider, cwd: "/project", model: "m", modeId },
    s.launch,
  );
  sessions.push(session);
  return session;
}

describe("managed remote Amble tools", () => {
  it.each([false, true])(
    "retains private output authority through the last owner authorization (revoke=%s)",
    async (revoke) => {
      const s = setup();
      let allowed = true,
        entered!: () => void,
        release!: () => void;
      const ready = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const result: AmbleToolResult = { content: [{ type: "text", text: "private snapshot" }] };
      retainAmbleToolOutputGuard(result, () => {
        if (!allowed) throw new Error("SOURCE_REVOKED");
      });
      s.executeTool.mockResolvedValueOnce(result);
      let calls = 0;
      s.authority.authorizeNativeOwner.mockImplementation(async () => {
        if (++calls === 2) {
          entered();
          await held;
        }
      });
      const pending = s.adapter.executeTool("amble_call", {
        name: "list_models",
        arguments: { value: "exact" },
      });
      const outcome = pending.then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      );
      try {
        await ready;
        if (revoke) allowed = false;
        release();
        const observed = await outcome;
        if (revoke) {
          expect("error" in observed && observed.error).toEqual(new Error("SOURCE_REVOKED"));
          expect(observed).not.toHaveProperty("value");
        } else expect(observed).toMatchObject({ value: { content: "private snapshot" } });
        expect(s.executeTool).toHaveBeenCalledOnce();
      } finally {
        release();
        await outcome;
      }
    },
  );

  it("pages the entire permitted catalog beyond the paired tool limit and returns exact schemas", async () => {
    const s = setup();
    const names: string[] = [];
    let offset: number | undefined = 0;
    do {
      const page = JSON.parse((await s.adapter.executeTool("amble_tools", { offset })).content);
      names.push(...page.tools.map((tool: { name: string }) => tool.name));
      offset = page.nextOffset;
    } while (offset !== undefined);
    expect(names).toEqual([...s.tools.keys()]);
    const schema = JSON.parse(
      (await s.adapter.executeTool("amble_tools", { name: "create_agents" })).content,
    );
    expect(schema.inputSchema.required).toEqual(["value"]);
    expect(schema.inputSchema.properties.value.type).toBe("string");
    const search = JSON.parse(
      (await s.adapter.executeTool("amble_tools", { query: "LIST_MODELS" })).content,
    );
    expect(search.tools.map((tool: { name: string }) => tool.name)).toEqual(["list_models"]);
  });

  it("still answers the previous lyre_ tool names from saved conversations", async () => {
    const s = setup();
    const schema = JSON.parse(
      (await s.adapter.executeTool("lyre_tools", { name: "create_agents" })).content,
    );
    expect(schema.inputSchema.required).toEqual(["value"]);
    expect(canonicalRemoteAmbleToolName("lyre_call")).toBe("amble_call");
    expect(canonicalRemoteAmbleToolName("amble_tools")).toBe("amble_tools");
    expect(canonicalRemoteAmbleToolName("lyre_other")).toBeNull();
  });

  it("runs the real managed tool loop through the caller catalog with schemas and visible structured output", async () => {
    const s = setup();
    s.source.complete.mockResolvedValueOnce(
      call("amble_call", { name: "fixture_64", arguments: { value: "last tool" } }) as never,
    );
    const session = await open(s);
    expect(s.client.capabilities.supportsNativePaseoTools).toBe(true);
    expect((await session.run("Use the last tool")).finalText).toBe("done");
    expect(s.executeTool).toHaveBeenCalledWith(
      "fixture_64",
      { value: "last tool" },
      { signal: expect.any(AbortSignal) },
    );
    const request = s.source.complete.mock.calls[0]![0] as unknown as {
      tools: { name: string }[];
      messages: { content: string }[];
    };
    expect(request.tools.map((tool) => tool.name)).toEqual(["amble_tools", "amble_call"]);
    expect(request.messages[0]!.content).toContain("create_agents or create_agent");
    expect(JSON.stringify(s.source.complete.mock.calls[1])).toContain("last tool");
    expect(s.source.executeTool).not.toHaveBeenCalled();
  });

  it.each(["amble_call", "lyre_call"])(
    "%s asks for the underlying tool in Build",
    async (wrapper) => {
      const s = setup();
      s.source.complete.mockResolvedValueOnce(
        call(wrapper, { name: "create_agents", arguments: { value: "team" } }) as never,
      );
      const session = await open(s, "build");
      let approve!: () => void;
      const requested = new Promise<void>((resolve) => {
        approve = resolve;
      });
      session.subscribe((event) => {
        if (event.type === "permission_requested") approve();
      });
      const turn = session.run("Create a team");
      await requested;
      expect(s.executeTool).not.toHaveBeenCalled();
      const permission = session.getPendingPermissions()[0]!;
      expect(permission).toMatchObject({
        name: "create_agents",
        mcp: { server: "amble", tool: "create_agents" },
        input: { value: "team" },
      });
      expect(
        answerFromToolPolicy(
          {
            preapproved: [{ kind: "mcp", server: "amble", tool: "create_agents" }],
            unmatched: "deny",
          },
          permission,
        ),
      ).toEqual({ behavior: "allow" });
      expect(
        answerFromToolPolicy(
          {
            preapproved: [{ kind: "mcp", server: "amble", tool: wrapper }],
            unmatched: "deny",
          },
          permission,
        )?.behavior,
      ).toBe("deny");
      const home = createTempDirSync("amble-managed-tool-rules-");
      try {
        const ruleFor = (tool: string, verb = "deny") => {
          writeFileSync(
            path.join(home, TOOL_RULES_FILE),
            JSON.stringify({ version: 1, tools: { [tool]: verb } }),
          );
          return applyToolApprovalRules(structuredClone(permission), { home, mayAutoAllow: true });
        };
        expect(ruleFor("mcp__amble__create_agents")).toMatchObject({ verdict: "deny" });
        expect(ruleFor("create_agents")).toMatchObject({ verdict: "deny" });
        // Wrapper rules a person already saved keep blocking or asking, but never allow.
        expect(ruleFor(wrapper)).toMatchObject({ verdict: "deny" });
        expect(ruleFor(`${wrapper}(name=create_agents)`)).toMatchObject({ verdict: "deny" });
        expect(ruleFor(wrapper, "ask")).toEqual({ kind: "ask" });
        expect(ruleFor(wrapper, "allow")).toEqual({ kind: "none" });
        expect(ruleFor("create_agents", "allow")).toMatchObject({ verdict: "allow" });
      } finally {
        removeTempDirSync(home);
      }
      await session.respondToPermission(permission.id, { behavior: "allow" });
      await turn;
      expect(s.executeTool).toHaveBeenCalledOnce();
    },
  );

  it.each([
    { label: "malformed arguments", input: { name: "create_agents", arguments: null } },
    { label: "unknown tool", input: { name: "missing_tool", arguments: {} } },
  ])("returns a tool error without prompting for $label", async ({ input }) => {
    const s = setup();
    s.source.complete.mockResolvedValueOnce(call("amble_call", input) as never);
    const session = await open(s, "build");
    const events = vi.fn();
    session.subscribe(events);
    await expect(session.run("Run the tool")).resolves.toMatchObject({ finalText: "done" });
    expect(session.getPendingPermissions()).toEqual([]);
    expect(events.mock.calls.some(([event]) => event.type === "permission_requested")).toBe(false);
    expect(s.executeTool).not.toHaveBeenCalled();
    const second = s.source.complete.mock.calls[1]![0];
    expect(second.messages).toContainEqual(
      expect.objectContaining({
        role: "tool",
        toolCallId: expect.any(String),
        content: expect.stringMatching(/REMOTE_TOOL_UNSUPPORTED|Invalid input/),
      }),
    );
  });

  it("keeps Deny and Plan read-only even for an invented unadvertised call", async () => {
    const s = setup();
    s.source.complete.mockResolvedValueOnce(
      call("amble_call", { name: "create_agents", arguments: { value: "team" } }) as never,
    );
    const session = await open(s, "build");
    session.subscribe((event) => {
      if (event.type === "permission_requested")
        void session.respondToPermission(event.request.id, { behavior: "deny" });
    });
    await session.run("Create a team");
    expect(s.executeTool).not.toHaveBeenCalled();
    s.source.complete.mockResolvedValueOnce(
      call("amble_call", { name: "create_agents", arguments: { value: "team" } }) as never,
    );
    await session.setMode("plan");
    await session.run("Plan");
    const request = s.source.complete.mock.calls[2]![0] as unknown as { tools: { name: string }[] };
    expect(request.tools.map((tool) => tool.name)).toEqual(["amble_tools"]);
    expect(s.executeTool).not.toHaveBeenCalled();
  });

  it("does not disclose or call a disabled tool and validates the actual submitted arguments", async () => {
    const s = setup();
    s.tools.delete("create_agents");
    await expect(s.adapter.executeTool("amble_tools", { name: "create_agents" })).rejects.toThrow(
      "REMOTE_TOOL_UNSUPPORTED",
    );
    await expect(
      s.adapter.executeTool("amble_call", { name: "create_agents", arguments: {} }),
    ).rejects.toThrow("REMOTE_TOOL_UNSUPPORTED");
    await expect(
      s.adapter.executeTool("amble_call", { name: "list_models", arguments: { value: 1 } }),
    ).rejects.toThrow();
    expect(s.handler).not.toHaveBeenCalled();
  });

  it("withholds late results after Owner revocation and propagates cancellation", async () => {
    const s = setup();
    s.executeTool.mockImplementationOnce(async () => {
      s.authority.authorizeNativeOwner.mockRejectedValue(
        new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE"),
      );
      return { content: [{ type: "text", text: "private late output" }] };
    });
    await expect(
      s.adapter.executeTool("amble_call", { name: "list_models", arguments: { value: "models" } }),
    ).rejects.toThrow("REMOTE_CONTEXT_UNAVAILABLE");
    const canceled = new AbortController();
    canceled.abort();
    await expect(
      s.adapter.executeTool("amble_tools", {}, undefined, undefined, canceled.signal),
    ).rejects.toThrow();
    expect(s.executeTool).toHaveBeenCalledOnce();
  });

  it("preserves the gateway-only path when Amble tools are disabled or the launch is unstamped", async () => {
    const s = setup();
    const session = await s.client.createSession(
      { provider: s.client.provider, cwd: "/project", model: "m" },
      { ...s.launch, paseoTools: undefined },
    );
    sessions.push(session);
    await session.run("Hello");
    const request = s.source.complete.mock.calls[0]![0] as unknown as { tools: unknown[] };
    expect(request.tools).toEqual([]);
    expect(s.executeTool).not.toHaveBeenCalled();
  });

  it("refreshes the injected catalog on reopen and keeps history-only opens tool-free", async () => {
    const root = await createTempDir("amble-managed-tools-reopen-", { cleanup: "manual" });
    try {
      const s = setup();
      const client = new RemoteAgentClient({
        provider: s.client.provider,
        models: [{ id: "m", provider: s.client.provider, label: "M" }],
        binding: s.source,
        contextAuthority: s.authority,
        contextStore: new RemoteContextStore(root),
      });
      const config = { provider: client.provider, cwd: root, model: "m", modeId: "auto" };
      const first = await client.createSession(config, s.launch);
      sessions.push(first);
      await first.run("First");
      const handle = first.describePersistence()!;
      await first.close();
      s.tools.delete("create_agents");
      const reopened = await client.resumeSession(handle, config, s.launch);
      sessions.push(reopened);
      s.source.complete.mockResolvedValueOnce(
        call("amble_call", { name: "create_agents", arguments: { value: "team" } }) as never,
      );
      await reopened.run("Continue");
      expect(s.executeTool).not.toHaveBeenCalled();
      const history = await client.resumeSession(handle, config, s.launch, { purpose: "history" });
      sessions.push(history);
      const before = s.source.complete.mock.calls.length;
      for await (const _event of history.streamHistory()) {
        /* Inspect without executing. */
      }
      expect(s.source.complete).toHaveBeenCalledTimes(before);
      await expect(history.run("Must not run")).rejects.toThrow("unavailable");
      expect(s.executeTool).not.toHaveBeenCalled();
      await reopened.close();
      await history.close();
    } finally {
      await removeTempDir(root);
    }
  });

  it("cancels an active catalog operation on session close", async () => {
    const s = setup();
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    s.executeTool.mockImplementationOnce(
      async (_name, _input, context: { signal?: AbortSignal }) => {
        entered();
        await waitForAbort(context.signal!);
        return { content: [] };
      },
    );
    s.source.complete.mockResolvedValueOnce(
      call("amble_call", { name: "list_models", arguments: { value: "models" } }) as never,
    );
    const session = await open(s);
    const turn = session.run("List models");
    await started;
    await session.close();
    await expect(turn).rejects.toThrow();
    expect(s.source.complete).toHaveBeenCalledOnce();
  });
});
