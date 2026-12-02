import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import type { ManagedAgent } from "../../../server/agent/agent-manager.js";
import type { AgentStreamEvent } from "../../../server/agent/agent-sdk-types.js";
import { ChannelPromptBroker, type ChannelPromptSurface } from "../channel-prompts/index.js";
import { createChannelAgentExecutionAdapter } from "./execution-adapter.js";
import { createChannelAgentService } from "./service.js";
import type {
  ChannelDelivery,
  ChannelExecution,
  ChannelInboundMessage,
  ChannelRunInteraction,
  ChannelTransportFactory,
} from "./contracts.js";

const abortedSignal = (signal: AbortSignal) =>
  new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
const management = { assertCurrent: () => undefined };
const baseConfig: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  provider: "claude",
  mode: "project",
  projectId: "project-1",
  allowedUserIds: ["person"],
  allowedChannelIds: ["channel"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:synthetic" },
};

describe("service registers the author-bound turn", () => {
  let directory: string;
  let service: ReturnType<typeof createChannelAgentService>;
  let receive: (value: ChannelDelivery) => Promise<void>;
  let broker: ChannelPromptBroker;
  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), "amble-channel-prompts-"));
    broker = new ChannelPromptBroker();
  });
  afterEach(async () => {
    await service.dispose();
    rmSync(directory, { recursive: true, force: true });
  });
  const surface: ChannelPromptSurface = {
    capabilities: { code: true, approval: true },
    sendCodePrompt: async () => undefined,
    sendApprovalPrompt: async () => undefined,
  };
  const delivery = (prompts?: ChannelPromptSurface): ChannelDelivery => ({
    message: {
      eventId: "e1",
      platform: "telegram",
      workspaceId: "w",
      channelId: "channel",
      threadId: "t",
      userId: "person",
      text: "hi",
      occurredAt: new Date().toISOString(),
    },
    reply: vi.fn(async () => undefined),
    ...(prompts ? { prompts } : {}),
  });
  async function start(run: ChannelExecution["run"], config = baseConfig) {
    const factory: ChannelTransportFactory = (options) => {
      receive = options.onMessage;
      return {
        start: async () => undefined,
        stop: async () => undefined,
        status: () => ({ state: "online" }),
      };
    };
    service = createChannelAgentService({
      directory,
      prompts: broker,
      transportFactory: factory,
      execution: {
        authorize: vi.fn(async () => true),
        create: vi.fn(async () => ({ agentId: "agent-1", workspaceId: "ws" })),
        run,
        cancel: vi.fn(async () => undefined),
      },
    });
    await service.start();
    await service.configure(config, management);
  }

  it("offers prompts only while the turn runs, then cancels any live one", async () => {
    let during: boolean | undefined;
    let interaction: ChannelRunInteraction | undefined;
    await start(async (_c, _m, _conv, _s, _a, given) => {
      during = broker.chatCodeAvailable("agent-1");
      interaction = given;
      return { status: "completed", text: "ok" };
    });
    await receive(delivery(surface));
    await service.idle();
    expect(during).toBe(true);
    expect(interaction).toBeDefined();
    expect(broker.chatCodeAvailable("agent-1")).toBe(false);
  });

  it("never makes the chat an approval or code surface for a Bot", async () => {
    let offered: { code: boolean; approval: boolean } | undefined;
    let interaction: ChannelRunInteraction | undefined;
    let code: string | undefined;
    const run: ChannelExecution["run"] = async (_c, _m, _conv, _s, _a, given) => {
      offered = {
        code: broker.chatCodeAvailable("agent-1"),
        approval: broker.chatApprovalAvailable("agent-1"),
      };
      interaction = given;
      code = await broker.requestCode({
        agentId: "agent-1",
        label: "x",
        consume: async () => true,
      });
      return { status: "completed", text: "ok" };
    };
    await start(run, {
      ...baseConfig,
      mode: "chat",
      projectId: null,
      bot: { agentId: "agent-1", dotId: "dot-1" },
    });
    await receive(delivery(surface));
    await service.idle();
    expect(offered).toEqual({ code: false, approval: false });
    expect(interaction).toBeUndefined();
    expect(code).toBe("unavailable");
  });

  it("offers nothing when the transport supplies no prompt surface", async () => {
    let during: boolean | undefined;
    let interaction: ChannelRunInteraction | undefined;
    await start(async (_c, _m, _conv, _s, _a, given) => {
      during = broker.chatCodeAvailable("agent-1");
      interaction = given;
      return { status: "completed", text: "ok" };
    });
    await receive(delivery());
    await service.idle();
    expect(during).toBe(false);
    expect(interaction).toBeUndefined();
  });

  it("ending the turn cancels a pending code prompt", async () => {
    let status: Promise<string> | undefined;
    await start(async () => {
      status = broker.requestCode({ agentId: "agent-1", label: "x", consume: async () => true });
      return { status: "completed", text: "ok" };
    });
    await receive(delivery(surface));
    await service.idle();
    expect(await status).toBe("cancelled");
  });

  it("never lets a marked bot approve the tool request its own message raised", async () => {
    let offer!: (token: string) => void;
    const offered = new Promise<string>((resolve) => (offer = resolve));
    const decided: string[] = [];
    const cards: ChannelPromptSurface = {
      ...surface,
      sendApprovalPrompt: async (request) => offer(request.token),
    };
    await start(
      async (_c, _m, _conv, _s, _a, given) => {
        const status = given!.requestApproval({ title: "t", detail: "d" });
        const answer = { token: await offered, platform: "telegram" as const, userId: "peer" };
        decided.push(broker.decide({ ...answer, approve: true }));
        decided.push(broker.decide({ ...answer, approve: false }));
        await status;
        return { status: "completed", text: "ok" };
      },
      { ...baseConfig, allowedUserIds: ["person", "peer"], botUserIds: ["peer"] },
    );
    await receive({ ...delivery(cards), message: { ...delivery().message, userId: "peer" } });
    await service.idle();
    expect(decided).toEqual(["wrong_author", "accepted"]);
  });

  it("stop aborts the turn and the pending approval settles as cancelled", async () => {
    vi.useFakeTimers();
    try {
      let status: Promise<string> | undefined;
      await start(async (_c, _m, _conv, signal, _a, given) => {
        status = given!.requestApproval({ title: "t", detail: "d" });
        await abortedSignal(signal);
        return { status: "canceled", text: "stopped" };
      });
      await receive(delivery(surface));
      await vi.advanceTimersByTimeAsync(10);
      await receive({
        ...delivery(surface),
        message: { ...delivery().message, eventId: "e2", text: "stop" },
      });
      await vi.advanceTimersByTimeAsync(1_500);
      expect(await status).toBe("cancelled");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("execution adapter approvals in chat", () => {
  const message: ChannelInboundMessage = {
    platform: "telegram",
    eventId: "event-1",
    workspaceId: "group",
    channelId: "channel",
    threadId: "thread",
    userId: "person",
    text: "make a change",
    occurredAt: new Date().toISOString(),
  };
  const workspace = {
    workspaceId: "workspace-1",
    projectId: "project-1",
    cwd: "/f",
    archivedAt: null,
    createdAt: "x",
  };
  function build(requestName = "Bash") {
    const agents = new Map<string, ManagedAgent>();
    const request: AgentPermissionRequest = {
      id: "perm-1",
      provider: "claude",
      name: requestName,
      kind: "tool",
      title: "Run a command",
      description: "ls",
    } as AgentPermissionRequest;
    const respond = vi.fn(async () => undefined);
    const state = { register: true };
    const deps = {
      agentManager: {
        getAgent: vi.fn((id: string) => agents.get(id) ?? null),
        loadStoredAgentHistory: vi.fn(async () => {
          throw new Error("none");
        }),
        createAgent: vi.fn(async (config, id, options) => {
          const agent = {
            id,
            provider: config.provider,
            config,
            owner: options.owner,
            workspaceId: options.workspaceId,
            labels: options.labels,
            pendingPermissions: new Map(),
            activeTurnId: null,
          } as unknown as ManagedAgent;
          agents.set(id!, agent);
          return agent;
        }),
        streamAgent: vi.fn(async function* (): AsyncGenerator<AgentStreamEvent> {
          if (state.register)
            for (const agent of agents.values()) agent.pendingPermissions.set("perm-1", request);
          yield { type: "permission_requested", provider: "claude", request } as AgentStreamEvent;
          yield {
            type: "timeline",
            provider: "claude",
            item: { type: "assistant_message", text: "Done" },
          } as AgentStreamEvent;
          yield { type: "turn_completed", provider: "claude" } as AgentStreamEvent;
        }),
        getTimeline: vi.fn(() => []),
        cancelAgentRun: vi.fn(async () => ({ status: "settled" as const })),
        cancelAgentRunIfCurrent: vi.fn(async () => ({ status: "settled" as const })),
        respondToPermission: respond,
      },
      projects: { get: vi.fn(async () => ({ projectId: "project-1", archivedAt: null })) },
      workspaces: {
        get: vi.fn(async () => workspace),
        listAll: vi.fn(async () => [workspace]),
      },
      provisioning: { createChatWorkspace: vi.fn() },
      paseoHome: "/f/home",
    } as never;
    const adapter = createChannelAgentExecutionAdapter(deps);
    return { adapter, agents, respond, request, state };
  }
  async function run(
    ctx: ReturnType<typeof build>,
    answer: ReturnType<ChannelRunInteraction["requestApproval"]> | undefined,
  ) {
    const conversation = await ctx.adapter.create(
      baseConfig,
      message,
      "key",
      new AbortController().signal,
    );
    const requestApproval = vi.fn(() => answer!);
    return {
      requestApproval,
      result: await ctx.adapter.run(
        baseConfig,
        message,
        conversation,
        new AbortController().signal,
        () => undefined,
        answer ? { requestApproval } : undefined,
      ),
    };
  }

  it("approve answers the pending request and lets the turn finish", async () => {
    const ctx = build();
    const { result } = await run(ctx, Promise.resolve("approved"));
    expect(ctx.respond).toHaveBeenCalledWith(expect.any(String), "perm-1", { behavior: "allow" });
    expect(result.status).toBe("completed");
  });

  it("deny answers deny", async () => {
    const ctx = build();
    await run(ctx, Promise.resolve("denied"));
    expect(ctx.respond).toHaveBeenCalledWith(expect.any(String), "perm-1", {
      behavior: "deny",
      message: "Declined in chat.",
    });
  });

  it("an unanswered card (expired) leaves the request pending in Amble", async () => {
    const ctx = build();
    const { result } = await run(ctx, Promise.resolve("expired"));
    expect(ctx.respond).not.toHaveBeenCalled();
    expect(result.status).toBe("needs_input");
  });

  it("a request already settled elsewhere cannot be answered from a stale card", async () => {
    const ctx = build();
    const conversation = await ctx.adapter.create(
      baseConfig,
      message,
      "key",
      new AbortController().signal,
    );
    // The request was settled in Amble before the card was answered.
    ctx.state.register = false;
    const result = await ctx.adapter.run(
      baseConfig,
      message,
      conversation,
      new AbortController().signal,
      () => undefined,
      { requestApproval: async () => "approved" },
    );
    expect(ctx.respond).not.toHaveBeenCalled();
    expect(result.status).toBe("needs_input");
  });

  it("never offers chat approval for sign-in or code requests", async () => {
    const ctx = build("site_login_code");
    const { requestApproval, result } = await run(ctx, Promise.resolve("approved"));
    expect(requestApproval).not.toHaveBeenCalled();
    expect(result.status).toBe("needs_input");
  });

  it("without an interaction (no prompt surface) it behaves as before", async () => {
    const ctx = build();
    const { result } = await run(ctx, undefined);
    expect(result.status).toBe("needs_input");
    expect(ctx.respond).not.toHaveBeenCalled();
  });

  it("owner-only: refuses to answer if the author left the allowlist meanwhile", async () => {
    const ctx = build();
    const conversation = await ctx.adapter.create(
      baseConfig,
      message,
      "key",
      new AbortController().signal,
    );
    const revoked = { ...baseConfig, allowedUserIds: [] };
    await expect(
      ctx.adapter.run(
        revoked,
        message,
        conversation,
        new AbortController().signal,
        () => undefined,
        { requestApproval: async () => "approved" },
      ),
    ).rejects.toThrow();
    expect(ctx.respond).not.toHaveBeenCalled();
  });
});
