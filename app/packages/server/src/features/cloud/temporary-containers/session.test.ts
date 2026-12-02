import { expect, test, vi } from "vitest";
import type pino from "pino";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import type { RuntimeContainerRecord, TemporaryContainersRuntime } from "./runtime.js";
import { TemporaryContainersService } from "./service.js";
import { TemporaryContainersSession } from "./session.js";

const CONTAINER: RuntimeContainerRecord = {
  id: "abc123",
  name: "amble-tmp-abc123",
  image: "alpine:latest",
  state: "running",
  status: "Up 1 minute",
  createdAt: "2026-09-21T09:59:00.000Z",
  expiresAt: "2026-09-21T11:00:00.000Z",
};

function harness(authorized: boolean, overrides: Partial<TemporaryContainersRuntime> = {}) {
  const messages: SessionOutboundMessage[] = [];
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as pino.Logger;
  const runtime: TemporaryContainersRuntime = {
    probe: vi.fn().mockResolvedValue({ available: true, runtime: "docker", version: "27.1.1" }),
    list: vi.fn().mockResolvedValue({
      status: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
    }),
    create: vi.fn().mockResolvedValue(CONTAINER),
    remove: vi.fn().mockResolvedValue(true),
    action: vi.fn().mockResolvedValue(true),
    tool: vi.fn().mockResolvedValue({ output: "hello", truncated: false }),
    ...overrides,
  };
  const session = new TemporaryContainersSession({
    host: { emit: (message) => messages.push(message) },
    logger,
    authorized: () => authorized,
    service: new TemporaryContainersService({ runtime }),
  });
  return { session, messages, runtime };
}

test("a narrower grant is refused at the boundary for every container operation", async () => {
  const { session, messages, runtime } = harness(false);

  await session.handleListRequest({ type: "sandbox.container.list.request", requestId: "r1" });
  await session.handleCreateRequest({
    type: "sandbox.container.create.request",
    requestId: "r2",
    image: "alpine:latest",
    ttlMinutes: 15,
  });
  await session.handleRemoveRequest({
    type: "sandbox.container.remove.request",
    requestId: "r3",
    containerId: "abc123",
  });
  await session.handleActionRequest({
    type: "sandbox.container.action.request",
    requestId: "r4",
    containerId: "abc123",
    action: "stop",
  });
  await session.handleToolRequest({
    type: "sandbox.container.tool.request",
    requestId: "r5",
    containerId: "abc123",
    operation: "logs",
    tail: 20,
  });

  expect(messages).toHaveLength(5);
  for (const message of messages) {
    expect(message).toMatchObject({
      type: "rpc_error",
      payload: {
        code: "TEMPORARY_CONTAINERS_DENIED",
        error: "Managing temporary containers requires host management access on this host.",
      },
    });
  }
  expect(runtime.list).not.toHaveBeenCalled();
  expect(runtime.create).not.toHaveBeenCalled();
  expect(runtime.remove).not.toHaveBeenCalled();
  expect(runtime.action).not.toHaveBeenCalled();
  expect(runtime.tool).not.toHaveBeenCalled();
});

test("an authorized list emits runtime status and containers", async () => {
  const { session, messages } = harness(true);
  await session.handleListRequest({ type: "sandbox.container.list.request", requestId: "r1" });

  expect(messages).toEqual([
    {
      type: "sandbox.container.list.response",
      payload: {
        requestId: "r1",
        runtime: { available: true, runtime: "docker", version: "27.1.1" },
        containers: [CONTAINER],
      },
    },
  ]);
});

test("an authorized running-scope list forwards the read-only scope", async () => {
  const { session, messages, runtime } = harness(true);
  await session.handleListRequest({
    type: "sandbox.container.list.request",
    requestId: "r4",
    scope: "running",
  });

  expect(runtime.list).toHaveBeenCalledWith("running");
  expect(messages[0]).toMatchObject({ type: "sandbox.container.list.response" });
});

test("a failed create emits a bounded error and no container record", async () => {
  const { session, messages } = harness(true, {
    create: vi.fn().mockRejectedValue(new Error("docker: permission denied at /var/run")),
  });
  await session.handleCreateRequest({
    type: "sandbox.container.create.request",
    requestId: "r2",
    image: "alpine:latest",
    ttlMinutes: 60,
  });

  expect(messages).toEqual([
    {
      type: "rpc_error",
      payload: {
        requestId: "r2",
        requestType: "sandbox.container.create.request",
        code: "TEMPORARY_CONTAINERS_FAILED",
        error: "The temporary container request failed. Check the host container runtime.",
      },
    },
  ]);
  expect(JSON.stringify(messages)).not.toContain("/var/run");
});

test("an authorized remove reports whether the owned container was removed", async () => {
  const { session, messages } = harness(true, { remove: vi.fn().mockResolvedValue(false) });
  await session.handleRemoveRequest({
    type: "sandbox.container.remove.request",
    requestId: "r3",
    containerId: "abc123",
  });

  expect(messages).toEqual([
    {
      type: "sandbox.container.remove.response",
      payload: { requestId: "r3", containerId: "abc123", removed: false },
    },
  ]);
});

test("an authorized lifecycle action emits its result", async () => {
  const { session, messages, runtime } = harness(true);
  await session.handleActionRequest({
    type: "sandbox.container.action.request",
    requestId: "r5",
    containerId: "abc123",
    action: "pause",
  });

  expect(runtime.action).toHaveBeenCalledWith("abc123", "pause");
  expect(messages).toEqual([
    {
      type: "sandbox.container.action.response",
      payload: {
        requestId: "r5",
        containerId: "abc123",
        action: "pause",
        succeeded: true,
      },
    },
  ]);
});

test("an authorized tool request emits bounded output", async () => {
  const { session, messages, runtime } = harness(true);
  await session.handleToolRequest({
    type: "sandbox.container.tool.request",
    requestId: "r6",
    containerId: "abc123",
    operation: "logs",
    tail: 20,
  });

  expect(runtime.tool).toHaveBeenCalledWith(
    expect.objectContaining({ containerId: "abc123", operation: "logs", tail: 20 }),
  );
  expect(messages).toEqual([
    {
      type: "sandbox.container.tool.response",
      payload: {
        requestId: "r6",
        containerId: "abc123",
        operation: "logs",
        output: "hello",
        truncated: false,
      },
    },
  ]);
});
