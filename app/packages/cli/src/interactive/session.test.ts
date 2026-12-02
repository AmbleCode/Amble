import { describe, expect, it, vi } from "vitest";
import path from "node:path";
import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";
import { runInteractive } from "./session.js";
import type {
  InteractiveClient,
  InteractiveDependencies,
  InteractiveOptions,
  TerminalView,
} from "./contracts.js";

type Message = Parameters<InteractiveClient["subscribeAgentTimeline"]>[1] extends (
  message: infer T,
) => void
  ? T
  : never;
const options: InteractiveOptions = {
  daemonTarget: { kind: "instance", home: "/private-test-home" },
  cwd: "/project",
};
const agent = (id: string, overrides: Partial<AgentSnapshotPayload> = {}) =>
  ({
    id,
    provider: "test-provider",
    model: null,
    cwd: "/project",
    title: id,
    workspaceId: "workspace",
    status: "idle",
    pendingPermissions: [],
    updatedAt: "2026-10-05T10:00:00Z",
    ...overrides,
  }) as AgentSnapshotPayload;
const timeline = (text = "Prior response", maxSeq = 3) => ({
  window: { maxSeq },
  epoch: "epoch",
  entries: [{ item: { type: "assistant_message", text } }],
  hasOlder: false,
});

function fixture(
  reads: Array<string | null | (() => string | null | Promise<string | null>)> = ["/exit"],
) {
  const views: TerminalView[] = [];
  const handlers: Array<(message: Message) => void> = [];
  const subscriptions: Array<ReturnType<InteractiveClient["subscribeAgentTimeline"]>> = [];
  const client = {
    fetchAgents: vi.fn(async () => ({
      entries: [{ agent: agent("first") }, { agent: agent("other", { cwd: "/other" }) }],
    })),
    fetchAgent: vi.fn(async ({ agentId }: { agentId: string }) => ({ agent: agent(agentId) })),
    fetchAgentTimeline: vi.fn(async () => timeline()),
    subscribeAgentTimeline: vi.fn((_id: string, handler: (message: Message) => void) => {
      handlers.push(handler);
      const subscription = Object.assign(vi.fn(), {
        ready: Promise.resolve(),
        release: vi.fn(async () => {}),
        subscriptionId: "test",
      });
      subscriptions.push(subscription);
      return subscription;
    }),
    listProjects: vi.fn(async () => ({
      projects: [
        { projectId: "project", projectDisplayName: "Project", projectRootPath: "/project" },
      ],
    })),
    scheduleList: vi.fn(async () => ({ schedules: [], error: null })),
    getProvidersSnapshot: vi.fn(async () => ({
      entries: [{ provider: "test-provider", label: "Test", status: "ready", enabled: true }],
    })),
    listProviderModels: vi.fn(async () => ({
      models: [{ id: "model", label: "Model" }],
      error: null,
    })),
    setAgentModel: vi.fn(async () => {}),
    sendAgentMessage: vi.fn(async () => {}),
    cancelAgent: vi.fn(async () => {}),
    respondToPermission: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const ui = {
    show: vi.fn((view: TerminalView) => views.push(structuredClone(view))),
    read: vi.fn(async () => {
      const next = reads.shift();
      return typeof next === "function" ? next() : (next ?? null);
    }),
    choose: vi.fn(async (): Promise<string | null> => null),
    restoreDraft: vi.fn(),
    close: vi.fn(),
  };
  const dependencies: InteractiveDependencies = {
    connect: vi.fn(async () => client as unknown as InteractiveClient),
    create: vi.fn(async () => "created"),
    send: vi.fn(async () => {}),
    terminal: vi.fn(() => ui),
    commandHelp: vi.fn(() => "Existing command help"),
  };
  return {
    client,
    ui,
    dependencies,
    views,
    handlers,
    subscriptions,
    text: () => views.flatMap((view) => view.lines).join("\n"),
  };
}

describe("interactive CLI composition", () => {
  it("keeps computer scope concise while full paths remain available through status", async () => {
    const f = fixture(["/status", "/exit"]);
    const home = "C:\\Work\\profiles\\owned-preview";
    const cwd = "/approved/team/application";
    await runInteractive(
      undefined,
      { ...options, cwd, daemonTarget: { kind: "instance", home } },
      f.dependencies,
    );
    expect(f.views.at(-1)?.context).toBe("application · Local · …\\profiles\\owned-preview");
    expect(f.text()).toContain(`Computer: home ${home}`);
    expect(f.text()).toContain(`Project: ${cwd}`);
    expect(f.client.sendAgentMessage).not.toHaveBeenCalled();
    expect(f.dependencies.create).not.toHaveBeenCalled();
  });

  it("resolves local relative project selection without rewriting remote paths", async () => {
    const local = fixture();
    await runInteractive(undefined, { ...options, cwd: "." }, local.dependencies);
    expect(local.dependencies.connect).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: path.resolve(".") }),
    );
    const remote = fixture();
    await runInteractive(
      undefined,
      {
        ...options,
        daemonTarget: { kind: "endpoint", host: "devbox:6767" },
        cwd: "/remote/project",
      },
      remote.dependencies,
    );
    expect(remote.dependencies.connect).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: "/remote/project" }),
    );
  });
  it("opens the home view without creating, messaging, or acknowledging agents", async () => {
    const f = fixture();
    await runInteractive(undefined, options, f.dependencies);
    expect(f.text()).toContain("Projects");
    expect(f.text()).toContain("Recent conversations");
    expect(f.text()).toContain("Scheduled tasks");
    expect(f.client.fetchAgents).toHaveBeenCalledWith(
      expect.objectContaining({
        sort: [{ key: "updated_at", direction: "desc" }],
      }),
    );
    expect(f.dependencies.create).not.toHaveBeenCalled();
    expect(f.dependencies.send).not.toHaveBeenCalled();
    expect(f.client.cancelAgent).not.toHaveBeenCalled();
    expect(f.ui.close).toHaveBeenCalledOnce();
    expect(f.client.close).toHaveBeenCalledOnce();
  });

  it("creates only after a task, then sends follow-ups through the existing owner", async () => {
    const f = fixture(["first task", "follow-up", "/exit"]);
    f.ui.choose.mockResolvedValue("");
    await runInteractive(undefined, { ...options, provider: "test-provider" }, f.dependencies);
    expect(f.dependencies.create).toHaveBeenCalledWith(
      "first task",
      expect.objectContaining({ cwd: "/project", daemonTarget: options.daemonTarget }),
    );
    expect(f.dependencies.send).toHaveBeenCalledWith(
      "created",
      "follow-up",
      expect.objectContaining({ workspace: "workspace", daemonTarget: options.daemonTarget }),
    );
    expect(f.subscriptions[0]).toHaveBeenCalledOnce();
    expect(f.client.cancelAgent).not.toHaveBeenCalled();
  });

  it("does not create on provider/model picker cancellation and restores the task", async () => {
    const f = fixture(["my task", "/exit"]);
    await runInteractive(undefined, options, f.dependencies);
    expect(f.dependencies.create).not.toHaveBeenCalled();
    expect(f.ui.restoreDraft).toHaveBeenCalledWith("my task");
  });

  it("resumes the latest project conversation and keeps its workspace and provider", async () => {
    const f = fixture(["follow-up", "/exit"]);
    await runInteractive(undefined, { ...options, continue: true }, f.dependencies);
    expect(f.client.fetchAgent).toHaveBeenCalledWith({ agentId: "first" });
    expect(f.dependencies.create).not.toHaveBeenCalled();
    expect(f.dependencies.send).toHaveBeenCalledWith(
      "first",
      "follow-up",
      expect.objectContaining({ workspace: "workspace", provider: "test-provider" }),
    );
    expect(f.text()).toContain("Prior response");
  });

  it("opens the session picker for resume without an ID and scopes it to the project", async () => {
    const f = fixture();
    f.ui.choose.mockResolvedValueOnce("first");
    await runInteractive(undefined, { ...options, pickSession: true }, f.dependencies);
    const choices = f.ui.choose.mock.calls[0]?.[1] as unknown;
    expect(choices).toEqual([expect.objectContaining({ value: "first" })]);
  });

  it("ignores old selection events after switching conversations", async () => {
    const f = fixture([
      "/sessions second",
      () => {
        f.handlers[0]!({
          type: "agent_stream",
          payload: {
            agentId: "first",
            timestamp: "now",
            seq: 9,
            epoch: "epoch",
            event: {
              type: "timeline",
              provider: "test-provider",
              item: { type: "assistant_message", text: "OLD SESSION LEAK" },
            },
          },
        });
        return "/exit";
      },
    ]);
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    expect(f.text()).not.toContain("OLD SESSION LEAK");
    expect(f.subscriptions).toHaveLength(2);
    expect(f.subscriptions[0]).toHaveBeenCalledOnce();
    expect(f.subscriptions[1]).toHaveBeenCalledOnce();
  });

  it("deduplicates events that arrive during the history read", async () => {
    const f = fixture();
    f.client.fetchAgentTimeline.mockImplementationOnce(async () => {
      f.handlers[0]!({
        type: "agent_stream",
        payload: {
          agentId: "first",
          timestamp: "now",
          seq: 3,
          epoch: "epoch",
          event: {
            type: "timeline",
            provider: "test-provider",
            item: { type: "assistant_message", text: "Same response" },
          },
        },
      });
      return timeline("Same response", 3);
    });
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    const final = f.views.findLast((view) => view.title === "Conversation");
    expect(final?.lines.filter((line) => line === "Same response")).toHaveLength(1);
  });

  it("renders streamed assistant chunks as continuous text instead of repeated message headings", async () => {
    const f = fixture([
      () => {
        for (const [index, text] of [" and live", " output\nnext line"].entries()) {
          f.handlers[0]!({
            type: "agent_stream",
            payload: {
              agentId: "first",
              timestamp: "now",
              seq: index + 4,
              epoch: "epoch",
              event: {
                type: "timeline",
                provider: "test-provider",
                item: { type: "assistant_message", text },
              },
            },
          });
        }
        expect(f.views.at(-1)?.lines).toEqual([
          "",
          "Agent",
          "Prior response and live output",
          "next line",
        ]);
        return "/exit";
      },
    ]);
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
  });

  it("keeps live output out of the home page and refreshes history after reconnection", async () => {
    const f = fixture([
      "/home",
      () => {
        f.handlers[0]!({
          type: "agent_stream",
          payload: {
            agentId: "first",
            timestamp: "now",
            seq: 9,
            epoch: "epoch",
            event: {
              type: "timeline",
              provider: "test-provider",
              item: { type: "assistant_message", text: "Hidden conversation update" },
            },
          },
        });
        expect(f.views.at(-1)?.lines).not.toContain("Hidden conversation update");
        f.handlers[0]!({
          type: "agent.timeline.subscription_restored",
          payload: { agentId: "first", subscriptionId: "restored" },
        });
        return "/exit";
      },
    ]);
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    expect(f.client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
  });

  it("retains the draft on host denial and does not fall back to another computer", async () => {
    const f = fixture(["private task", "/exit"]);
    vi.mocked(f.dependencies.send).mockRejectedValueOnce({
      code: "ACCESS_DENIED",
      message: "This project is not approved.",
    });
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    expect(f.text()).toContain("ACCESS_DENIED");
    expect(f.ui.restoreDraft).toHaveBeenCalledWith("private task");
    expect(f.dependencies.connect).toHaveBeenCalledTimes(1);
    expect(f.dependencies.create).not.toHaveBeenCalled();
  });

  it("returns from navigation without reopening the session and shows sent follow-ups there", async () => {
    const f = fixture([
      "/help",
      "/back",
      () => {
        expect(f.views.at(-1)?.title).toBe("Conversation");
        expect(f.views.at(-1)?.lines).toContain("Prior response");
        return "/home";
      },
      "follow-up",
      () => {
        expect(f.views.at(-1)?.title).toBe("Conversation");
        return "/exit";
      },
    ]);
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    expect(f.client.fetchAgent).toHaveBeenCalledTimes(1);
    expect(f.client.subscribeAgentTimeline).toHaveBeenCalledTimes(1);
    expect(f.dependencies.send).toHaveBeenCalledWith("first", "follow-up", expect.anything());
  });

  it("requires an explicit decision on an exact, still-pending permission", async () => {
    const f = fixture(["/permissions", "/exit"]);
    const pending = {
      id: "request-1",
      provider: "test-provider",
      name: "Run tests",
      kind: "tool" as const,
      description: "npm test",
    };
    f.client.fetchAgent.mockResolvedValue({
      agent: agent("first", { pendingPermissions: [pending] }),
    });
    f.ui.choose.mockResolvedValueOnce("request-1").mockResolvedValueOnce("deny");
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    expect(f.client.respondToPermission).toHaveBeenCalledWith("first", "request-1", {
      behavior: "deny",
    });
  });

  it("updates permission status only when the host resolves the request", async () => {
    const f = fixture([
      () => {
        f.handlers[0]!({
          type: "agent_stream",
          payload: {
            agentId: "first",
            timestamp: "now",
            event: {
              type: "permission_requested",
              provider: "test-provider",
              request: { id: "pending", provider: "test-provider", name: "Tool", kind: "tool" },
            },
          },
        });
        expect(f.views.at(-1)?.status).toMatch(/^Needs permission/);
        f.handlers[0]!({
          type: "agent_stream",
          payload: {
            agentId: "first",
            timestamp: "now",
            event: {
              type: "permission_resolved",
              provider: "test-provider",
              requestId: "pending",
              resolution: { behavior: "deny" },
            },
          },
        });
        expect(f.views.at(-1)?.status).toMatch(/^Permission resolved/);
        return "/exit";
      },
    ]);
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    expect(f.client.respondToPermission).not.toHaveBeenCalled();
  });

  it("never answers a cancelled or withdrawn permission request", async () => {
    const f = fixture(["/permissions", "/permissions", "/exit"]);
    const pending = {
      id: "request-1",
      provider: "test-provider",
      name: "Tool",
      kind: "tool" as const,
    };
    f.client.fetchAgent.mockResolvedValue({
      agent: agent("first", { pendingPermissions: [pending] }),
    });
    f.ui.choose
      .mockResolvedValueOnce("request-1")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("request-1")
      .mockImplementationOnce(async () => {
        f.client.fetchAgent.mockResolvedValueOnce({ agent: agent("first") });
        return "allow";
      });
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    expect(f.client.respondToPermission).not.toHaveBeenCalled();
    expect(f.text()).toContain("PERMISSION_NOT_FOUND");
  });

  it("remains useful offline and does not start a daemon or a provider automatically", async () => {
    const f = fixture(["/help", "/commands daemon start", "/exit"]);
    vi.mocked(f.dependencies.connect).mockRejectedValue({
      code: "DAEMON_UNREACHABLE",
      message: "Computer offline",
      details: "Start the local daemon explicitly.",
    });
    await runInteractive(undefined, options, f.dependencies);
    expect(f.text()).toContain("DAEMON_UNREACHABLE");
    expect(f.text()).toContain("Controls");
    expect(f.dependencies.commandHelp).toHaveBeenCalledWith("daemon start");
    expect(f.dependencies.create).not.toHaveBeenCalled();
  });

  it("rejects conflicting resume options and machine output before opening a terminal", async () => {
    const f = fixture();
    await expect(
      runInteractive(undefined, { ...options, resume: "first", continue: true }, f.dependencies),
    ).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
    await expect(
      runInteractive(undefined, { ...options, json: true }, f.dependencies),
    ).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
    expect(f.dependencies.terminal).not.toHaveBeenCalled();
    expect(f.dependencies.connect).not.toHaveBeenCalled();
  });

  it("changes a resumed session model without creating or restarting an agent", async () => {
    const f = fixture(["/model", "/exit"]);
    f.ui.choose.mockResolvedValueOnce("model");
    await runInteractive(undefined, { ...options, resume: "first" }, f.dependencies);
    expect(f.client.setAgentModel).toHaveBeenCalledWith("first", "model");
    expect(f.dependencies.create).not.toHaveBeenCalled();
    expect(f.client.cancelAgent).not.toHaveBeenCalled();
  });

  it("does not create a duplicate when a created conversation cannot be opened", async () => {
    const f = fixture(["task", "another task", "/exit"]);
    f.client.fetchAgent.mockRejectedValue({
      code: "DAEMON_UNREACHABLE",
      message: "Connection lost after create.",
    });
    await runInteractive(undefined, { ...options, provider: "test-provider" }, f.dependencies);
    expect(f.dependencies.create).toHaveBeenCalledOnce();
    expect(f.text()).toContain("/sessions created");
    expect(f.text()).toContain("CONVERSATION_REOPEN_REQUIRED");
  });
});
