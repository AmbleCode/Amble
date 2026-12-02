import { afterEach, expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  DaemonClient,
  DaemonConnectionError,
  type CancelScheduleRunOptions,
  type ScheduleCancelRunPayload,
} from "./daemon-client.js";

interface FixtureInternals {
  transport: object | null;
  connectionState: { status: string };
  lastServerInfoMessage: { features: Record<string, unknown> };
  waiters: Set<unknown>;
  resolveWaiters(message: SessionOutboundMessage): void;
  clearWaiters(error: Error): void;
}
const clients: FixtureInternals[] = [];
const options: CancelScheduleRunOptions = {
  requestId: "cancel-request",
  scheduleId: "schedule-1",
  runId: "captured-run-1",
};
function fixture(feature: unknown = true) {
  const socket = vi.fn();
  const send = vi.fn<(frame: string | Uint8Array | ArrayBuffer) => void>();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "schedule-cancellation-fixture",
    webSocketFactory: socket,
  });
  const internal = client as unknown as FixtureInternals;
  Object.assign(internal, {
    transport: { send },
    connectionState: { status: "connected" },
    lastServerInfoMessage: {
      features: feature === "absent" ? {} : { scheduleRunCancellation: feature },
    },
  });
  clients.push(internal);
  return { client, internal, send, socket };
}
function reply(overrides: Partial<ScheduleCancelRunPayload> = {}): SessionOutboundMessage {
  return {
    type: "schedule/cancel-run/response",
    payload: { ...options, status: "settled", error: null, ...overrides },
  } as SessionOutboundMessage;
}
afterEach(() => {
  for (const internal of clients.splice(0)) {
    internal.clearWaiters(new DaemonConnectionError("Fixture closed"));
    internal.transport = null;
  }
  vi.useRealTimers();
});

test.each(["absent", false, "true", 1, null])(
  "peer advertisement %s does not permit a cancellation RPC or connection attempt",
  async (feature) => {
    const f = fixture(feature);
    await expect(f.client.scheduleCancelRun(options)).rejects.toThrow(
      "SCHEDULE_RUN_CANCEL_UNAVAILABLE",
    );
    expect(f.send).not.toHaveBeenCalled();
    expect(f.socket).not.toHaveBeenCalled();
    expect(f.internal.waiters.size).toBe(0);
  },
);

test.each(["idle", "connecting", "disconnected"])(
  "does not queue/replay a cancellation from a %s connection",
  async (status) => {
    const f = fixture();
    f.internal.connectionState = { status };
    await expect(f.client.scheduleCancelRun(options)).rejects.toThrow(
      "SCHEDULE_RUN_CANCEL_UNAVAILABLE",
    );
    expect(f.send).not.toHaveBeenCalled();
    expect(f.internal.waiters.size).toBe(0);
  },
);

test.each(["requestId", "scheduleId", "runId"] as const)(
  "rejects an empty %s before transport",
  async (key) => {
    const f = fixture();
    await expect(f.client.scheduleCancelRun({ ...options, [key]: "" })).rejects.toThrow();
    expect(f.send).not.toHaveBeenCalled();
  },
);

test("the real namespace/request waiter ignores each mismatched ID and unrelated response", async () => {
  const f = fixture();
  const result = f.client.scheduleCancelRun(options);
  expect(JSON.parse(f.send.mock.calls[0]![0] as string)).toEqual({
    type: "session",
    message: { type: "schedule/cancel-run", ...options },
  });
  for (const wrong of [
    reply({ requestId: "other-request" }),
    reply({ scheduleId: "other-schedule" }),
    reply({ runId: "other-run" }),
    {
      type: "schedule/delete/response",
      payload: { requestId: options.requestId, scheduleId: options.scheduleId, error: null },
    } as SessionOutboundMessage,
  ]) {
    f.internal.resolveWaiters(wrong);
    expect(f.internal.waiters.size).toBe(1);
  }
  f.internal.resolveWaiters(reply({ status: "not_current" }));
  await expect(result).resolves.toMatchObject({ ...options, status: "not_current", error: null });
  expect(f.send).toHaveBeenCalledOnce();
  expect(f.socket).not.toHaveBeenCalled();
});

test("pending cancellation retains all original IDs when caller options mutate after send", async () => {
  const f = fixture();
  const original = { ...options };
  const mutable = { ...original };
  const result = f.client.scheduleCancelRun(mutable);
  expect(JSON.parse(f.send.mock.calls[0]![0] as string)).toEqual({
    type: "session",
    message: { type: "schedule/cancel-run", ...original },
  });
  mutable.requestId = "substituted-request";
  mutable.scheduleId = "substituted-schedule";
  mutable.runId = "substituted-run";

  // Even an echo carrying the original request ID cannot substitute the target.
  f.internal.resolveWaiters(reply({ ...mutable, requestId: original.requestId }));
  expect(f.internal.waiters.size).toBe(1);
  f.internal.resolveWaiters(reply({ ...original, requestId: mutable.requestId }));
  expect(f.internal.waiters.size).toBe(1);
  f.internal.resolveWaiters(reply(original));
  await expect(result).resolves.toEqual({ ...original, status: "settled", error: null });
  expect(f.send).toHaveBeenCalledOnce();
  expect(f.socket).not.toHaveBeenCalled();
});

test.each(["settled", "refused", "not_running", "not_current", "unavailable"] as const)(
  "returns the host's %s disposition without manufacturing causal cancellation or retrying",
  async (status) => {
    const f = fixture();
    const result = f.client.scheduleCancelRun(options);
    f.internal.resolveWaiters(reply({ status }));
    await expect(result).resolves.toEqual({ ...options, status, error: null });
    expect(f.send).toHaveBeenCalledOnce();
  },
);

test("authorization rpc_error stays an error with no legacy fallback or automatic retry", async () => {
  const f = fixture();
  const result = f.client.scheduleCancelRun(options);
  f.internal.resolveWaiters({
    type: "rpc_error",
    payload: {
      requestId: "other-request",
      requestType: "schedule/cancel-run",
      error: "SCHEDULE_RUN_CANCEL_DENIED",
      code: "schedule_request_failed",
    },
  });
  expect(f.internal.waiters.size).toBe(1);
  f.internal.resolveWaiters({
    type: "rpc_error",
    payload: {
      requestId: options.requestId!,
      requestType: "schedule/cancel-run",
      error: "SCHEDULE_RUN_CANCEL_DENIED",
      code: "schedule_request_failed",
    },
  });
  await expect(result).rejects.toThrow("SCHEDULE_RUN_CANCEL_DENIED");
  expect(f.send).toHaveBeenCalledOnce();
});

test.each(["transport", "connection", "capability"] as const)(
  "rejects a pending matching response after %s changes, without replay",
  async (changed) => {
    const f = fixture();
    const result = f.client.scheduleCancelRun(options);
    if (changed === "transport") f.internal.transport = { send: vi.fn() };
    if (changed === "connection") f.internal.connectionState = { status: "connected" };
    if (changed === "capability")
      f.internal.lastServerInfoMessage.features.scheduleRunCancellation = false;
    f.internal.resolveWaiters(reply());
    expect(f.internal.waiters.size).toBe(1);
    f.internal.clearWaiters(new DaemonConnectionError("Connection changed"));
    await expect(result).rejects.toThrow("Connection changed");
    expect(f.send).toHaveBeenCalledOnce();
  },
);

test("does not return a settled result if the connection changes after waiter fulfillment", async () => {
  const f = fixture();
  const result = f.client.scheduleCancelRun(options);
  f.internal.resolveWaiters(reply());
  f.internal.transport = { send: vi.fn() };
  await expect(result).rejects.toThrow("SCHEDULE_RUN_CANCEL_CONNECTION_CHANGED");
  expect(f.send).toHaveBeenCalledOnce();
});

test("a non-null disposition error does not become a positive result or expose its content", async () => {
  const f = fixture();
  const result = f.client.scheduleCancelRun(options);
  f.internal.resolveWaiters(reply({ error: "private diagnostic" }));
  await expect(result).rejects.toThrow(/^SCHEDULE_RUN_CANCEL_UNAVAILABLE$/);
  expect(f.send).toHaveBeenCalledOnce();
});

test("an unknown transport write result propagates once and removes its waiter", async () => {
  const f = fixture();
  f.send.mockImplementationOnce(() => {
    throw new Error("unknown write result");
  });
  await expect(f.client.scheduleCancelRun(options)).rejects.toThrow("unknown write result");
  expect(f.send).toHaveBeenCalledOnce();
  expect(f.internal.waiters.size).toBe(0);
});

test("timeout leaves the write outcome unknown and never retries cancellation", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const result = f.client.scheduleCancelRun(options);
  const rejected = expect(result).rejects.toMatchObject({ code: "DAEMON_REQUEST_TIMEOUT" });
  await vi.advanceTimersByTimeAsync(60_001);
  await rejected;
  expect(f.send).toHaveBeenCalledOnce();
  expect(f.internal.waiters.size).toBe(0);
});
