import { describe, expect, it, vi } from "vitest";
import type { PaseoToolResult } from "../../../server/agent/tools/types.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import {
  CrossHostComputerBroker,
  CrossHostComputerError,
  WorkOnThisComputerSession,
  registerWorkOnThisComputerTools,
} from "./index.js";

function fakeTransport(computerId = "laptop-1", label = "Laptop") {
  const sent: Array<{ operationId: string; class: string; agentId?: string; path?: string }> = [];
  const cancelled: string[] = [];
  return {
    sent,
    cancelled,
    transport: {
      subscriptionId: "sub-1",
      computerId,
      label,
      sendExecute: (input: {
        operationId: string;
        request: { kind: string; path?: string };
        class: string;
        agentId?: string;
      }) => {
        sent.push({
          operationId: input.operationId,
          class: input.class,
          ...(input.agentId ? { agentId: input.agentId } : {}),
          ...(input.request.path ? { path: input.request.path } : {}),
        });
      },
      sendCancel: (operationId: string) => cancelled.push(operationId),
    },
  };
}

describe("cross-host computer broker", () => {
  it("lists a registered laptop, routes typed requests and resolves only its own replies", async () => {
    const broker = new CrossHostComputerBroker({ timeoutMs: 1000 });
    const controller = new AbortController();
    const fake = fakeTransport();
    broker.register(fake.transport, controller.signal);
    expect(broker.listComputers()).toEqual([
      { computerId: "laptop-1", label: "Laptop", classes: ["read", "change", "command"] },
    ]);
    const running = broker.execute(
      "laptop-1",
      { kind: "read_file", path: "/tmp/a" },
      { agentId: "agent-9" },
    );
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]).toMatchObject({
      class: "read",
      agentId: "agent-9",
      path: "/tmp/a",
    });
    const operationId = fake.sent[0]!.operationId;
    // A reply through another subscription or for another operation is refused.
    expect(broker.receiveReply("other-sub", operationId, { status: "ok" })).toBe(false);
    expect(broker.receiveReply("sub-1", "other-op", { status: "ok" })).toBe(false);
    expect(
      broker.receiveReply("sub-1", operationId, { status: "ok", output: { content: "hi" } }),
    ).toBe(true);
    expect(await running).toEqual({
      result: { status: "ok", output: { content: "hi" } },
      label: "Laptop",
    });
    expect(broker.receiveReply("sub-1", operationId, { status: "ok" })).toBe(false);
  });

  it("returns unavailable without a computer and outcome unknown when the connection drops", async () => {
    const broker = new CrossHostComputerBroker({ timeoutMs: 1000 });
    await expect(
      broker.execute("missing", { kind: "list_files", path: "/" }, {}),
    ).rejects.toMatchObject({
      code: "unavailable",
    });
    const controller = new AbortController();
    const fake = fakeTransport();
    broker.register(fake.transport, controller.signal);
    const running = broker.execute("laptop-1", { kind: "run_command", command: "echo hi" }, {});
    await Promise.resolve();
    const operationId = fake.sent[0]!.operationId;
    controller.abort();
    await expect(running).rejects.toBeInstanceOf(CrossHostComputerError);
    await expect(running).rejects.toMatchObject({ code: "outcome_unknown" });
    expect(fake.cancelled).not.toContain(operationId);
    expect(broker.listComputers()).toEqual([]);
  });

  it("sends cancel and reports outcome unknown when the caller stops waiting", async () => {
    const broker = new CrossHostComputerBroker({ timeoutMs: 1000 });
    const fake = fakeTransport();
    broker.register(fake.transport, new AbortController().signal);
    const caller = new AbortController();
    const running = broker.execute(
      "laptop-1",
      { kind: "run_command", command: "sleep 10" },
      { signal: caller.signal },
    );
    const operationId = fake.sent[0]!.operationId;
    caller.abort();
    await expect(running).rejects.toMatchObject({ code: "outcome_unknown" });
    expect(fake.cancelled).toEqual([operationId]);
  });

  it("times out and cancels a request the laptop never answers", async () => {
    vi.useFakeTimers();
    try {
      const broker = new CrossHostComputerBroker({ timeoutMs: 50 });
      const fake = fakeTransport();
      broker.register(fake.transport, new AbortController().signal);
      const running = broker.execute("laptop-1", { kind: "run_command", command: "sleep 10" }, {});
      const operationId = fake.sent[0]!.operationId;
      const expectation = expect(running).rejects.toMatchObject({ code: "timeout" });
      await vi.advanceTimersByTimeAsync(60);
      await expectation;
      expect(fake.cancelled).toEqual([operationId]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("work-on-this-computer tools", () => {
  function tools(broker: CrossHostComputerBroker) {
    const map = new Map<
      string,
      (input: unknown, context?: { signal?: AbortSignal }) => Promise<PaseoToolResult>
    >();
    registerWorkOnThisComputerTools((name, _config, handler) => map.set(name, handler), {
      broker,
      callerAgentId: "agent-3",
    });
    return map;
  }

  it("lists computers and describes an approved result as work on that computer", async () => {
    const broker = new CrossHostComputerBroker({ timeoutMs: 1000 });
    const fake = fakeTransport();
    broker.register(fake.transport, new AbortController().signal);
    const map = tools(broker);
    const list = await map.get("list_work_computers")!({});
    expect(list.content[0].text).toContain("Laptop (laptop-1)");
    const running = map.get("work_computer_read_file")!({
      computer: "laptop-1",
      path: "/tmp/a",
    });
    await Promise.resolve();
    const sent = fake.sent[0]!;
    expect(sent.class).toBe("read");
    expect(sent.agentId).toBe("agent-3");
    broker.receiveReply("sub-1", sent.operationId, {
      status: "ok",
      output: { path: "/tmp/a", content: "file body", truncated: false, size: 9 },
    });
    const result = await running;
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain("On Laptop");
    expect(result.content[0].text).toContain("file body");
    expect(result.structuredContent).toMatchObject({ status: "ok", onComputer: "Laptop" });
  });

  it("reports denial and unavailable states as tool errors", async () => {
    const broker = new CrossHostComputerBroker({ timeoutMs: 1000 });
    const fake = fakeTransport();
    broker.register(fake.transport, new AbortController().signal);
    const map = tools(broker);
    const deniedRun = map.get("work_computer_run_command")!({
      computer: "laptop-1",
      command: "rm -rf /tmp/x",
    });
    await Promise.resolve();
    const sent = fake.sent[0]!;
    expect(sent.class).toBe("command");
    broker.receiveReply("sub-1", sent.operationId, {
      status: "denied",
      message: "The owner denied this request.",
    });
    const denied = await deniedRun;
    expect(denied.isError).toBe(true);
    expect(denied.content[0].text).toContain("denied");
    expect(denied.content[0].text).toContain("On Laptop");
    const unavailable = await map.get("work_computer_list_files")!({
      computer: "missing",
      path: "/tmp",
    });
    expect(unavailable.isError).toBe(true);
    expect(unavailable.content[0].text).toContain("offering to work");
  });
});

describe("work-on-this-computer session", () => {
  it("registers the connection, routes execute messages and accepts only that connection's reply", async () => {
    const broker = new CrossHostComputerBroker({ timeoutMs: 1000 });
    const emitted: SessionOutboundMessage[] = [];
    const ownerEmits: SessionOutboundMessage[] = [];
    const ownerController = new AbortController();
    const owner = {
      id: "sub-1",
      responseId: "sub-1",
      source: {},
      signal: ownerController.signal,
      emit: (message: SessionOutboundMessage) => ownerEmits.push(message),
      emitBinary: () => {},
      emitAndWait: async () => {},
      emitBinaryAndWait: async () => {},
      release: async () => {},
    };
    const delivery = {
      begin: () => owner,
      subscriptionIds: (_source: object, family: string) =>
        family === "cross-host-computer" ? ["sub-1"] : [],
      releaseFamily: async () => {},
    } as unknown as SessionDelivery;
    const session = new WorkOnThisComputerSession({
      broker,
      delivery,
      emit: (message) => emitted.push(message),
    });
    const source = {};
    const registerMessage = {
      type: "cross.host.computer.register.request",
      requestId: "req-1",
      computerId: "laptop-1",
      label: "Laptop",
    } as Extract<SessionInboundMessage, { type: "cross.host.computer.register.request" }>;
    session.dispatch(registerMessage, source);
    expect(emitted).toEqual([
      {
        type: "cross.host.computer.register.response",
        payload: { requestId: "req-1", subscriptionId: "sub-1" },
      },
    ]);
    const running = broker.execute("laptop-1", { kind: "run_command", command: "echo hi" }, {});
    const execute = ownerEmits[0] as Extract<
      SessionOutboundMessage,
      { type: "cross.host.computer.execute" }
    >;
    expect(execute.type).toBe("cross.host.computer.execute");
    expect(execute.payload).toMatchObject({
      subscriptionId: "sub-1",
      computerId: "laptop-1",
      class: "command",
      request: { kind: "run_command", command: "echo hi" },
    });
    // A reply from a different source is ignored.
    session.dispatch(
      {
        type: "cross.host.computer.reply",
        subscriptionId: "sub-1",
        operationId: execute.payload.operationId,
        result: { status: "ok" },
      },
      {},
    );
    session.dispatch(
      {
        type: "cross.host.computer.reply",
        subscriptionId: "sub-1",
        operationId: execute.payload.operationId,
        result: {
          status: "ok",
          output: { exitCode: 0, stdout: "hi", stderr: "", timedOut: false, truncated: false },
        },
      },
      source,
    );
    expect((await running).result.status).toBe("ok");
    ownerController.abort();
    expect(broker.listComputers()).toEqual([]);
  });
});
