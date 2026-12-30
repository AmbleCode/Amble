import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import path from "node:path";
import os from "node:os";
import {
  SLACK_INTERRUPTED_TEXT,
  SLACK_STEER_PENDING_PERMISSION_TEXT,
  SLACK_STEERED_TEXT,
  createSlackAgentService,
  safeSlackText,
  slackPollDelayMs,
} from "./service.js";
import { drainChatAgents } from "../../conversations/chat-drain/index.js";
import { SlackStateStore, receiptKey, fingerprint } from "./store.js";
import type {
  SlackAgentConnectionConfig,
  SlackExecution,
  SlackHostTransport,
  SlackInboundJob,
} from "./types.js";
import { SlackHostError } from "./types.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const endpoint = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack";
const config: SlackAgentConnectionConfig = {
  connectionId: "connection-1",
  connectionToken: "a".repeat(40),
  installationId: "install-1",
  teamId: "TEAM",
  userId: "USER",
  accountId: "12345678-1234-4234-8234-123456789abc",
  endpoint,
  provider: "claude",
  chatEnabled: true,
  channels: [{ channelId: "CHAN", projectId: "project-1" }],
  enabled: true,
};
function job(overrides: Partial<SlackInboundJob> = {}): SlackInboundJob {
  return {
    id: "job-1",
    installationId: "install-1",
    teamId: "TEAM",
    userId: "USER",
    channelId: "CHAN",
    threadTs: "123.456",
    messageTs: "123.456",
    mode: "project",
    projectId: "project-1",
    text: "test instruction",
    operation: "message",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    ...overrides,
  };
}
function resultJobId(call: Parameters<SlackHostTransport["result"]>) {
  return call[1].jobId;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
describe("Slack host authorization and durable lifecycle", () => {
  let directory: string,
    transport: SlackHostTransport,
    execution: SlackExecution,
    service: ReturnType<typeof createSlackAgentService>;
  beforeEach(async () => {
    directory = await createTempDir("amble-slack-fixture-", { cleanup: "manual" });
    transport = {
      configure: vi.fn(async () => {}),
      revoke: vi.fn(async () => {}),
      poll: vi.fn(async () => []),
      result: vi.fn(async () => ({ delivery: "sent" as const })),
    };
    execution = {
      supportsChat: (p) => p === "claude",
      authorize: vi.fn(async () => true),
      create: vi.fn(async (_c, _j, key) => ({ agentId: key, workspaceId: "workspace-1" })),
      run: vi.fn(async () => ({ status: "completed", text: "Finished" })),
      cancel: vi.fn(async () => {}),
      steer: vi.fn(async () => "steered" as const),
    };
    service = createSlackAgentService({ directory, endpoint, transport, execution });
    await service.configure(config);
  });
  afterEach(async () => {
    await service.dispose();
    const target = path.resolve(directory);
    expect(path.dirname(target)).toBe(path.resolve(os.tmpdir()));
    expect(path.basename(target).startsWith("amble-slack-fixture-")).toBe(true);
    await removeTempDir(target);
  });
  function resultJobIds() {
    return vi.mocked(transport.result).mock.calls.map((call) => call[1].jobId);
  }
  async function deliver(...jobs: SlackInboundJob[]) {
    vi.mocked(transport.poll).mockResolvedValueOnce(jobs);
    await service.pollOnce();
    await service.drain();
  }
  it("leases no broker job while draining, and waits for admitted work without interrupting it", async () => {
    const gate = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(() => gate.promise);
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    service.beginDrain();
    await service.pollOnce();
    expect(transport.poll).toHaveBeenCalledTimes(1);
    expect(service.activeWork()).toEqual({ turns: 1, running: 1 });
    const warned = vi.fn();
    const waiting = service.waitForIdle({ warnEveryMs: 1, pollMs: 5, onWaiting: warned });
    await vi.waitFor(() => expect(warned).toHaveBeenCalled());
    expect(execution.cancel).not.toHaveBeenCalled();
    gate.resolve({ status: "completed", text: "Finished" });
    await expect(waiting).resolves.toBe(true);
  });
  describe("a drain that can still poll for stop requests", () => {
    const emptyPolls = async () => [];
    const waitForCancel = () => expect(execution.cancel).toHaveBeenCalled();
    const waitForResult = () => expect(transport.result).toHaveBeenCalled();
    const hasStopCanceled = () =>
      vi
        .mocked(transport.result)
        .mock.calls.some((c) => c[1].jobId === "stop-1" && c[1].status === "canceled");
    beforeEach(() => {
      transport.pollStops = vi.fn(emptyPolls);
    });
    it("sees a /stop while draining, cancels the running turn and leases no message", async () => {
      const entered = deferred<void>(),
        completed = deferred<{ status: "canceled"; text: string }>();
      const holdTurn = async (
        _connection: unknown,
        _job: unknown,
        _conversation: unknown,
        _signal: unknown,
        _assert: unknown,
        onSubmitted?: () => void,
      ) => {
        onSubmitted?.();
        entered.resolve();
        return completed.promise;
      };
      const resolveCancel = async () => {
        completed.resolve({ status: "canceled", text: "Stopped" });
      };
      vi.mocked(execution.run).mockImplementationOnce(holdTurn);
      vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
      await service.pollOnce();
      await entered.promise;
      service.beginDrain();
      vi.mocked(execution.cancel).mockImplementationOnce(resolveCancel);
      vi.mocked(transport.pollStops!).mockResolvedValueOnce([
        job({ id: "stop-1", operation: "stop", text: "job-1" }),
      ]);
      await service.pollOnce();
      await vi.waitFor(waitForCancel);
      await service.drain();
      expect(transport.poll).toHaveBeenCalledTimes(1);
      expect(hasStopCanceled()).toBe(true);
    });
    it("answers a message the broker leased anyway with the send-again notice, and never runs it", async () => {
      service.beginDrain();
      vi.mocked(transport.pollStops!).mockResolvedValueOnce([job({ id: "leased-1" })]);
      await service.pollOnce();
      await vi.waitFor(waitForResult);
      expect(execution.run).not.toHaveBeenCalled();
      expect(vi.mocked(transport.result).mock.calls[0]![1]).toMatchObject({
        jobId: "leased-1",
        status: "canceled",
        text: SLACK_INTERRUPTED_TEXT,
      });
    });
  });
  it("persists multiple connections and returns no tokens", async () => {
    await service.configure({ ...config, connectionId: "connection-2", userId: "UOTHER" });
    const listed = await service.list();
    expect(listed).toHaveLength(2);
    expect(JSON.stringify(listed)).not.toContain(config.connectionToken);
    const restored = createSlackAgentService({ directory, endpoint, transport, execution });
    expect(await restored.list()).toEqual(listed);
    await restored.dispose();
  });
  it.each([
    { userId: "UOTHER" },
    { teamId: "TOTHER" },
    { installationId: "install-2" },
    { channelId: "COTHER" },
    { projectId: "project-2" },
    { mode: "chat" as const, projectId: "project-1" },
    { expiresAt: new Date(0).toISOString() },
  ])("denies mismatched or expired jobs %j", async (overrides) => {
    await deliver(job(overrides));
    expect(execution.create).not.toHaveBeenCalled();
    expect(execution.run).not.toHaveBeenCalled();
    expect(transport.result).not.toHaveBeenCalled();
  });
  it("allows both modes in a project-linked channel with separate conversations", async () => {
    await deliver(job(), job({ id: "chat-1", mode: "chat", projectId: null }));
    expect(execution.run).toHaveBeenCalledTimes(2);
    expect(execution.create).toHaveBeenCalledTimes(2);
    const keys = vi.mocked(execution.create).mock.calls.map((call) => call[2]);
    expect(keys[0]).not.toEqual(keys[1]);
  });
  it("requires explicit chat channel approval including DM", async () => {
    await deliver(job({ mode: "chat", projectId: null, channelId: "DOTHER" }));
    expect(execution.run).not.toHaveBeenCalled();
    await service.configure({ ...config, channels: [] });
    await deliver(job({ mode: "chat", projectId: null }));
    expect(execution.run).not.toHaveBeenCalled();
  });
  it("rejects unsupported tools-disabled chat profiles", async () => {
    await expect(service.configure({ ...config, provider: "codex" })).rejects.toThrow(
      "SLACK_CHAT_PROFILE_UNSUPPORTED",
    );
  });
  it("durably suspends the prior grant on failed broker configure", async () => {
    vi.mocked(transport.configure).mockRejectedValueOnce(new Error("network"));
    await expect(service.configure({ ...config, enabled: false })).rejects.toThrow();
    expect((await service.list())[0]!.enabled).toBe(false);
  });
  it("requires immutable linked identity and the fixed public endpoint", async () => {
    await expect(service.configure({ ...config, userId: "UOTHER" })).rejects.toThrow(
      "SLACK_BINDING_IMMUTABLE",
    );
    await expect(
      service.configure({
        ...config,
        endpoint: "https://11111111111111111111.supabase.co/functions/v1/amble-slack",
      }),
    ).rejects.toThrow("SLACK_ENDPOINT_DENIED");
  });
  it("rechecks live resource access before output", async () => {
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        vi.mocked(execution.authorize).mockResolvedValue(false);
        return { status: "completed", text: "Private" };
      },
    );
    await deliver(job());
    expect(vi.mocked(transport.result).mock.calls.map((c) => c[1].status)).toEqual(["working"]);
  });
  it("replays a result after lost acknowledgement without another provider turn", async () => {
    const input = job();
    vi.mocked(transport.result).mockImplementation(async (_c, result) => {
      if (result.status === "completed") throw new Error("ack lost");
      return { delivery: "sent" as const };
    });
    await deliver(input);
    await deliver(input);
    expect(execution.run).toHaveBeenCalledTimes(1);
    expect(execution.cancel).not.toHaveBeenCalled();
    expect(
      vi.mocked(transport.result).mock.calls.filter((c) => c[1].status === "completed"),
    ).toHaveLength(2);
    await deliver({ ...input, text: "altered" });
    expect(execution.run).toHaveBeenCalledTimes(1);
  });
  it("recovers an uncertain persisted send without sending again", async () => {
    const input = job();
    const store = new SlackStateStore(directory);
    await store.update((state) => {
      state.receipts[receiptKey(config.connectionId, input.id)] = {
        fingerprint: fingerprint(input),
        connectionId: config.connectionId,
        revision: state.connections[0]!.revision,
        job: input,
        phase: "sending",
        conversation: { agentId: "existing", workspaceId: "workspace-1" },
      };
    });
    await deliver(input);
    expect(execution.run).not.toHaveBeenCalled();
    expect(vi.mocked(transport.result).mock.calls[0]![1].status).toBe("needs_input");
  });
  it("suppresses late output and cancels on revocation even when broker is offline", async () => {
    const entered = deferred<void>(),
      completed = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        entered.resolve();
        return completed.promise;
      },
    );
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(transport.revoke).mockRejectedValueOnce(new Error("offline"));
    await service.remove(config.connectionId);
    completed.resolve({ status: "completed", text: "Private late result" });
    await service.drain();
    expect(await service.list()).toEqual([]);
    expect(execution.cancel).toHaveBeenCalled();
    expect(vi.mocked(transport.result).mock.calls.map((c) => c[1].status)).toEqual(["working"]);
  });
  it("serializes same-thread turns and bounds independent work", async () => {
    let running = 0,
      peak = 0;
    vi.mocked(execution.run).mockImplementation(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        running++;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
        return { status: "completed", text: "done" };
      },
    );
    await deliver(
      job(),
      job({ id: "j2" }),
      job({ id: "j3", threadTs: "123.999" }),
      job({ id: "j4", threadTs: "123.888" }),
    );
    expect(peak).toBeLessThanOrEqual(2);
    expect(execution.run).toHaveBeenCalledTimes(4);
    expect(execution.create).toHaveBeenCalledTimes(3);
  });
  it("stop bypasses the same conversation queue and acknowledges existing cancellation", async () => {
    const entered = deferred<void>(),
      completed = deferred<{ status: "canceled"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        entered.resolve();
        return completed.promise;
      },
    );
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(execution.cancel).mockImplementationOnce(async () => {
      completed.resolve({ status: "canceled", text: "Stopped" });
    });
    await deliver(job({ id: "stop-1", operation: "stop", text: "job-1" }));
    expect(execution.cancel).toHaveBeenCalled();
    expect(
      vi
        .mocked(transport.result)
        .mock.calls.some((c) => c[1].jobId === "stop-1" && c[1].status === "canceled"),
    ).toBe(true);
  });
  it("keeps private conversations separate across linked people", async () => {
    await deliver(job());
    await service.configure({ ...config, connectionId: "connection-2", userId: "UOTHER" });
    vi.mocked(transport.poll).mockImplementation(async (c) =>
      c.connectionId === "connection-2" ? [job({ id: "j2", userId: "UOTHER" })] : [],
    );
    await service.pollOnce();
    await service.drain();
    expect(execution.create).toHaveBeenCalledTimes(2);
    expect(vi.mocked(execution.create).mock.calls[0]![2]).not.toEqual(
      vi.mocked(execution.create).mock.calls[1]![2],
    );
  });
  it("redacts paths and common credential forms and bounds output", () => {
    expect(safeSlackText("xoxb-secret C:\\Users\\user\\private /home/user/key secret=abc")).toBe(
      "[redacted] [local path] [local path] [redacted]",
    );
    expect(safeSlackText("x".repeat(10000))).toHaveLength(3000);
  });
  it("revokes active work on authoritative broker denial", async () => {
    const entered = deferred<void>(),
      completed = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        entered.resolve();
        return completed.promise;
      },
    );
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(transport.poll).mockRejectedValueOnce(new SlackHostError("SLACK_BROKER_AUTH_DENIED"));
    await service.pollOnce();
    expect(await service.list()).toEqual([]);
    expect(execution.cancel).toHaveBeenCalled();
    completed.resolve({ status: "completed", text: "late private output" });
    await service.drain();
    expect(vi.mocked(transport.result).mock.calls.map((call) => call[1].status)).toEqual([
      "working",
    ]);
  });
  it("preserves grants and active work on transient network failure", async () => {
    const entered = deferred<void>(),
      completed = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        entered.resolve();
        return completed.promise;
      },
    );
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(transport.poll).mockRejectedValueOnce(new SlackHostError("SLACK_BROKER_UNAVAILABLE"));
    await service.pollOnce();
    expect(await service.list()).toHaveLength(1);
    expect(execution.cancel).not.toHaveBeenCalled();
    completed.resolve({ status: "completed", text: "done" });
    await service.drain();
    expect(vi.mocked(transport.result).mock.calls.at(-1)![1].status).toBe("completed");
  });
  it("never cancels a newer turn when Stop names an older completed job", async () => {
    const original = job();
    await deliver(original);
    vi.mocked(execution.cancel).mockClear();
    const entered = deferred<void>(),
      completed = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        entered.resolve();
        return completed.promise;
      },
    );
    vi.mocked(transport.poll).mockResolvedValueOnce([job({ id: "newer-job" })]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(transport.poll).mockResolvedValueOnce([
      job({ id: "stop-old", operation: "stop", text: original.id }),
    ]);
    await service.pollOnce();
    await vi.waitFor(() =>
      expect(vi.mocked(transport.result).mock.calls.map(resultJobId).includes("stop-old")).toBe(
        true,
      ),
    );
    expect(execution.cancel).not.toHaveBeenCalled();
    completed.resolve({ status: "completed", text: "newer done" });
    await service.drain();
  });
  it("accepts valid PostgreSQL offset expiry and denies malformed expiry", async () => {
    await deliver(
      job({ expiresAt: new Date(Date.now() + 60000).toISOString().replace("Z", "+00:00") }),
    );
    expect(execution.run).toHaveBeenCalledTimes(1);
    await deliver(job({ id: "invalid-expiry", expiresAt: "2026-99-07T00:00:00+00:00" }));
    expect(execution.run).toHaveBeenCalledTimes(1);
  });
  it("disposes within a bounded deadline even if run and cancellation never settle", async () => {
    const entered = deferred<void>();
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        entered.resolve();
        return new Promise(() => {});
      },
    );
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(execution.cancel).mockImplementation(async () => new Promise(() => {}));
    const started = Date.now();
    await service.dispose();
    expect(Date.now() - started).toBeLessThan(3000);
    await service.pollOnce();
    expect(transport.poll).toHaveBeenCalledTimes(1);
  });
  it("stops only A while its newer queued B executes exactly once", async () => {
    const entered = deferred<void>(),
      finished = deferred<{ status: "canceled"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        entered.resolve();
        return finished.promise;
      },
    );
    vi.mocked(transport.poll).mockResolvedValueOnce([job(), job({ id: "queued-B" })]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(execution.cancel).mockImplementationOnce(async () => {
      finished.resolve({ status: "canceled", text: "stopped A" });
    });
    await deliver(job({ id: "stop-A", operation: "stop", text: "job-1" }));
    expect(vi.mocked(execution.run).mock.calls.map((call) => call[1].id)).toEqual([
      "job-1",
      "queued-B",
    ]);
    expect(execution.cancel).toHaveBeenCalledTimes(1);
    expect(vi.mocked(execution.cancel).mock.calls[0]![1]).toBe("job-1");
  });
  it("stops A during creation without invalidating its queued B", async () => {
    const creating = deferred<void>(),
      created = deferred<{ agentId: string; workspaceId: string }>();
    vi.mocked(execution.create).mockImplementationOnce(async () => {
      creating.resolve();
      return created.promise;
    });
    vi.mocked(transport.poll).mockResolvedValueOnce([job(), job({ id: "queued-B" })]);
    await service.pollOnce();
    await creating.promise;
    vi.mocked(transport.poll).mockResolvedValueOnce([
      job({ id: "stop-A", operation: "stop", text: "job-1" }),
    ]);
    await service.pollOnce();
    await vi.waitFor(() =>
      expect(vi.mocked(transport.result).mock.calls.map(resultJobId).includes("stop-A")).toBe(true),
    );
    created.resolve({ agentId: "original-A", workspaceId: "workspace-1" });
    await service.drain();
    expect(vi.mocked(execution.run).mock.calls.map((call) => call[1].id)).toEqual(["queued-B"]);
  });
  it("suspends/cancels old authority before an uncertain broker configure", async () => {
    const entered = deferred<void>(),
      finished = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(
      async (_connection, _job, _conversation, _signal, _assert, onSubmitted) => {
        onSubmitted?.();
        entered.resolve();
        return finished.promise;
      },
    );
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(transport.configure).mockImplementationOnce(async () => {
      expect((await service.list())[0]!.enabled).toBe(false);
      expect(execution.cancel).toHaveBeenCalled();
      throw new Error("ack lost after cloud commit");
    });
    await expect(
      service.configure({ ...config, channels: [{ channelId: "CHAN", projectId: null }] }),
    ).rejects.toThrow("ack lost");
    finished.resolve({ status: "completed", text: "late old private output" });
    await service.drain();
    expect((await service.list())[0]!.enabled).toBe(false);
    expect(vi.mocked(transport.result).mock.calls.map((call) => call[1].status)).toEqual([
      "working",
    ]);
  });
  it.each(["pending", "unknown", "denied"] as const)(
    "persists output delivery %s separately without rerunning or canceling execution",
    async (delivery) => {
      vi.mocked(transport.result).mockImplementation(async () => ({ delivery }));
      const input = job();
      await deliver(input);
      const receipt = (await new SlackStateStore(directory).load()).receipts[
        receiptKey(config.connectionId, input.id)
      ]!;
      expect(receipt.result?.status).toBe("completed");
      expect(receipt.delivery).toBe(delivery);
      await deliver(input);
      expect(execution.run).toHaveBeenCalledTimes(1);
      expect(execution.cancel).not.toHaveBeenCalled();
    },
  );
  it("stops A before submission while its working result is pending and lets B run once", async () => {
    const posting = deferred<void>(),
      posted = deferred<{ delivery: "sent" }>();
    vi.mocked(transport.result).mockImplementation(async (_connection, result) => {
      if (result.jobId === "job-1" && result.status === "working") {
        posting.resolve();
        return posted.promise;
      }
      return { delivery: "sent" };
    });
    vi.mocked(transport.poll).mockResolvedValueOnce([job(), job({ id: "queued-B" })]);
    await service.pollOnce();
    await posting.promise;
    vi.mocked(transport.poll).mockResolvedValueOnce([
      job({ id: "stop-A", operation: "stop", text: "job-1" }),
    ]);
    await service.pollOnce();
    await vi.waitFor(() =>
      expect(vi.mocked(transport.result).mock.calls.map(resultJobId).includes("stop-A")).toBe(true),
    );
    expect(execution.cancel).not.toHaveBeenCalled();
    posted.resolve({ delivery: "sent" });
    await service.drain();
    expect(vi.mocked(execution.run).mock.calls.map((call) => call[1].id)).toEqual(["queued-B"]);
  });
  it("stops the active turn when its authorized sender says stop, without starting a turn", async () => {
    const entered = deferred<void>(),
      completed = deferred<{ status: "canceled"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(async (_c, _j, _conv, _s, _a, onSubmitted) => {
      onSubmitted?.();
      entered.resolve();
      return completed.promise;
    });
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(execution.cancel).mockImplementationOnce(async () => {
      completed.resolve({ status: "canceled", text: "Stopped" });
    });
    await deliver(
      job({ id: "stop-text", operation: "message", messageTs: "123.457", text: "please stop" }),
    );
    expect(execution.cancel).toHaveBeenCalledWith(expect.anything(), "job-1");
    expect(execution.run).toHaveBeenCalledTimes(1);
    expect(
      vi
        .mocked(transport.result)
        .mock.calls.some((call) => call[1].jobId === "stop-text" && call[1].status === "canceled"),
    ).toBe(true);
  });
  it("steers the active turn from a follow-up message without starting another turn", async () => {
    const entered = deferred<void>(),
      completed = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(async (_c, _j, _conv, _s, _a, onSubmitted) => {
      onSubmitted?.();
      entered.resolve();
      return completed.promise;
    });
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(execution.steer).mockResolvedValueOnce("steered");
    vi.mocked(transport.poll).mockResolvedValueOnce([
      job({ id: "steer-1", messageTs: "123.457", text: "Please do the tests first." }),
    ]);
    await service.pollOnce();
    await vi.waitFor(() => expect(resultJobIds()).toContain("steer-1"));
    expect(execution.steer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: "steer-1", text: "Please do the tests first." }),
      expect.anything(),
      "job-1",
      expect.any(AbortSignal),
      expect.any(Function),
    );
    expect(execution.run).toHaveBeenCalledTimes(1);
    const ack = vi
      .mocked(transport.result)
      .mock.calls.find((call) => call[1].jobId === "steer-1")![1];
    expect(ack).toMatchObject({ status: "completed", text: SLACK_STEERED_TEXT });
    completed.resolve({ status: "completed", text: "done" });
    await service.drain();
  });
  it("reports a pending permission on steer without approving it", async () => {
    const entered = deferred<void>(),
      completed = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(async (_c, _j, _conv, _s, _a, onSubmitted) => {
      onSubmitted?.();
      entered.resolve();
      return completed.promise;
    });
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(execution.steer).mockResolvedValueOnce("pending_permission");
    vi.mocked(transport.poll).mockResolvedValueOnce([
      job({ id: "steer-1", operation: "steer", messageTs: "123.457", text: "go ahead" }),
    ]);
    await service.pollOnce();
    await vi.waitFor(() => expect(resultJobIds()).toContain("steer-1"));
    expect(
      vi.mocked(transport.result).mock.calls.find((call) => call[1].jobId === "steer-1")![1],
    ).toMatchObject({
      status: "needs_input",
      text: SLACK_STEER_PENDING_PERMISSION_TEXT,
    });
    completed.resolve({ status: "completed", text: "done" });
    await service.drain();
  });
  it.each([
    { id: "other-user", userId: "UOTHER" },
    { id: "reaction", source: "reaction" as const },
    { id: "edit", source: "edit" as const },
    { id: "bot", actorKind: "bot" as const },
    { id: "other-stop", userId: "UOTHER", operation: "stop" as const, text: "job-1" },
    { id: "other-steer", userId: "UOTHER", operation: "steer" as const, text: "redirect" },
  ])(
    "ignores a stop, steer or message that is not from the allowed person %j",
    async (overrides) => {
      execution.shouldReply = vi.fn(async () => true);
      await deliver(job({ mentioned: false, ...overrides }));
      expect(execution.create).not.toHaveBeenCalled();
      expect(execution.run).not.toHaveBeenCalled();
      expect(execution.cancel).not.toHaveBeenCalled();
      expect(execution.steer).not.toHaveBeenCalled();
      expect(execution.shouldReply).not.toHaveBeenCalled();
      expect(transport.result).not.toHaveBeenCalled();
    },
  );
  it("does not start a run when the reply decision declines or fails closed", async () => {
    execution.shouldReply = vi.fn(async () => false);
    await deliver(job({ id: "unmentioned-1", mentioned: false, messageTs: "123.500" }));
    expect(execution.run).not.toHaveBeenCalled();
    expect(transport.result).toHaveBeenCalledWith(
      config,
      expect.objectContaining({ jobId: "unmentioned-1", status: "denied", text: "" }),
      expect.any(AbortSignal),
    );
    execution.shouldReply = vi.fn(async () => {
      throw new Error("classifier unavailable");
    });
    await deliver(job({ id: "unmentioned-2", mentioned: false, messageTs: "123.501" }));
    expect(execution.run).not.toHaveBeenCalled();
    expect(
      vi
        .mocked(transport.result)
        .mock.calls.some(
          (call) => call[1].jobId === "unmentioned-2" && call[1].status === "denied",
        ),
    ).toBe(true);
  });
  it("never calls the reply decision for an unauthorised unmentioned message", async () => {
    const decide = vi.fn(async () => true);
    execution.shouldReply = decide;
    await deliver(job({ id: "unmentioned-other", mentioned: false, userId: "UOTHER" }));
    expect(decide).not.toHaveBeenCalled();
    expect(execution.run).not.toHaveBeenCalled();
    expect(transport.result).not.toHaveBeenCalled();
  });
  it("refuses a stop or steer after live authorization is revoked", async () => {
    const entered = deferred<void>(),
      completed = deferred<{ status: "completed"; text: string }>();
    vi.mocked(execution.run).mockImplementationOnce(async (_c, _j, _conv, _s, _a, onSubmitted) => {
      onSubmitted?.();
      entered.resolve();
      return completed.promise;
    });
    vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
    await service.pollOnce();
    await entered.promise;
    vi.mocked(execution.authorize).mockResolvedValue(false);
    vi.mocked(transport.poll).mockResolvedValueOnce([
      job({ id: "stop-late", operation: "stop", text: "job-1" }),
      job({ id: "steer-late", operation: "steer", messageTs: "123.457", text: "redirect" }),
    ]);
    await service.pollOnce();
    await vi.waitFor(() => expect(service.activeWork().turns).toBe(1));
    expect(execution.cancel).not.toHaveBeenCalled();
    expect(execution.steer).not.toHaveBeenCalled();
    completed.resolve({ status: "completed", text: "done" });
    await service.drain();
  });
  describe("host stop drain", () => {
    const quiet = { info: vi.fn(), warn: vi.fn() };
    const waitForRun = () => expect(execution.run).toHaveBeenCalled();
    const waitOnAbort = (_c: unknown, _j: unknown, _conv: unknown, signal: AbortSignal) =>
      new Promise<never>((_resolve, reject) => {
        const onAbort = () => reject(new Error("aborted"));
        signal.addEventListener("abort", onAbort);
      });
    const postedResults = () => vi.mocked(transport.result).mock.calls.map((call) => call[1]);
    it("cuts a turn that outlives the timeout short and posts an interrupted notice to its thread", async () => {
      vi.mocked(execution.run).mockImplementationOnce(waitOnAbort);
      vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
      await service.pollOnce();
      await vi.waitFor(waitForRun);
      const result = await drainChatAgents(
        { "slack-agent": service },
        { timeoutMs: 60, graceMs: 2_000, pollMs: 10, log: quiet },
      );
      expect(result.clean).toBe(false);
      expect(result.interrupted["slack-agent"]).toBe(1);
      expect(result.stillBusy).toEqual([]);
      expect(execution.cancel).toHaveBeenCalled();
      const posted = postedResults();
      expect(posted.at(-1)).toMatchObject({
        jobId: "job-1",
        status: "needs_input",
        text: SLACK_INTERRUPTED_TEXT,
      });
      // The broker is not polled again once the stop began.
      await service.pollOnce();
      expect(transport.poll).toHaveBeenCalledTimes(1);
    });
    it("lets a turn finish inside the timeout without interrupting it", async () => {
      const gate = deferred<{ status: "completed"; text: string }>();
      const waitGate = () => gate.promise;
      const finishGate = () => gate.resolve({ status: "completed", text: "Finished" });
      vi.mocked(execution.run).mockImplementationOnce(waitGate);
      vi.mocked(transport.poll).mockResolvedValueOnce([job()]);
      await service.pollOnce();
      await vi.waitFor(waitForRun);
      const draining = drainChatAgents(
        { "slack-agent": service },
        { timeoutMs: 5_000, pollMs: 10, log: quiet },
      );
      setTimeout(finishGate, 40);
      await expect(draining).resolves.toEqual({ clean: true, interrupted: {}, stillBusy: [] });
      expect(execution.cancel).not.toHaveBeenCalled();
      expect(vi.mocked(transport.result).mock.calls.at(-1)![1].text).toBe("Finished");
    });
  });
});

describe("Slack relay features", () => {
  let directory: string,
    transport: SlackHostTransport,
    execution: SlackExecution,
    service: ReturnType<typeof createSlackAgentService>,
    features: string[],
    scope: string;
  const dm = (id: string, ts: string, overrides: Partial<SlackInboundJob> = {}) =>
    job({
      id,
      channelId: "DCHAT",
      mode: "chat",
      projectId: null,
      threadTs: ts,
      messageTs: ts,
      ...overrides,
    });
  beforeEach(async () => {
    directory = await createTempDir("amble-slack-fixture-", { cleanup: "manual" });
    features = ["bot-name", "dm-flat"];
    scope = "1:writer";
    transport = {
      configure: vi.fn(async () => {}),
      revoke: vi.fn(async () => {}),
      poll: vi.fn(async () => []),
      result: vi.fn(async () => ({ delivery: "sent" as const })),
      supports: (_connection, feature) => features.includes(feature),
    };
    execution = {
      supportsChat: () => true,
      authorize: vi.fn(async () => true),
      create: vi.fn(async (_c, _j, key) => ({ agentId: key, workspaceId: "workspace-1" })),
      run: vi.fn(async () => ({
        status: "completed" as const,
        text: "Writer: Finished",
        botName: "Writer",
        plainText: "Finished",
      })),
      cancel: vi.fn(async () => {}),
      replyBot: async () => "Writer",
      conversationScope: async () => scope,
      exists: vi.fn(async () => true),
    };
    service = createSlackAgentService({ directory, endpoint, transport, execution });
    await service.configure({ ...config, channels: [{ channelId: "DCHAT", projectId: null }] });
  });
  afterEach(async () => {
    await service.dispose();
    const target = path.resolve(directory);
    expect(path.basename(target).startsWith("amble-slack-fixture-")).toBe(true);
    await removeTempDir(target);
  });
  async function deliver(next: SlackInboundJob) {
    vi.mocked(transport.poll).mockResolvedValueOnce([next]);
    await service.pollOnce();
    await service.drain();
  }
  const posted = () => vi.mocked(transport.result).mock.calls.map((call) => call[1]);

  it("keeps a direct message as one conversation until its Bot changes or it is deleted", async () => {
    await deliver(dm("a", "1.1"));
    await deliver(dm("b", "2.2"));
    expect(execution.create).toHaveBeenCalledTimes(1);
    scope = "2:writer";
    await deliver(dm("c", "3.3"));
    expect(execution.create).toHaveBeenCalledTimes(2);
    const gone = vi.mocked(execution.create).mock.calls[1]![2];
    vi.mocked(execution.exists!).mockImplementation(async (saved) => saved.agentId !== gone);
    await deliver(dm("d", "4.4"));
    expect(execution.create).toHaveBeenCalledTimes(3);
  });
  it("keeps one conversation per message with an older relay", async () => {
    features = [];
    await deliver(dm("a", "1.1"));
    await deliver(dm("b", "2.2"));
    expect(execution.create).toHaveBeenCalledTimes(2);
    expect(posted().at(-1)).toMatchObject({ text: "Writer: Finished" });
    expect(posted().at(-1)).not.toHaveProperty("botName");
  });
  it("posts under the Bot's name from the first message and does not save the name", async () => {
    await deliver(dm("a", "1.1"));
    expect(posted().map((result) => [result.status, result.botName, result.text])).toEqual([
      ["working", "Writer", "Working in Amble."],
      ["completed", "Writer", "Finished"],
    ]);
    const state = await new SlackStateStore(directory).load();
    expect(JSON.stringify(state.receipts)).not.toContain("botName");
  });
  it("saves no teammate or edit text and replays a job whose presence changed", async () => {
    const first = dm("a", "1.1", {
      teammates: [{ id: "U2", name: "Ana", away: false }],
      edits: [{ messageTs: "0.5", text: "edited words" }],
    });
    await deliver(first);
    const state = await new SlackStateStore(directory).load();
    expect(JSON.stringify(state)).not.toMatch(/Ana|edited words/);
    await deliver({ ...first, teammates: [{ id: "U2", name: "Ana", away: true }] });
    expect(execution.run).toHaveBeenCalledTimes(1);
    expect(posted().at(-1)).toMatchObject({ jobId: "a", status: "completed" });
  });
});

describe("broker poll cadence", () => {
  it("uses a thirty-second jittered baseline instead of three seconds", () => {
    expect(slackPollDelayMs(0, 30_000, () => 0)).toBe(24_000);
    expect(slackPollDelayMs(0, 30_000, () => 0.5)).toBe(30_000);
    expect(slackPollDelayMs(0, 30_000, () => 1)).toBe(36_000);
  });
  it("backs off a failing broker and never goes below the baseline", () => {
    expect(slackPollDelayMs(1, 30_000, () => 0)).toBe(48_000);
    expect(slackPollDelayMs(2, 30_000, () => 0)).toBe(96_000);
    expect(slackPollDelayMs(5, 30_000, () => 0.5)).toBe(300_000);
    // A configured faster interval still uses the owner's value for the baseline.
    expect(slackPollDelayMs(0, 500, () => 0.5)).toBe(500);
  });
});
