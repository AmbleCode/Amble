import type pino from "pino";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PushService } from "./push-service.js";

const payload = {
  title: "Finished",
  body: "Done",
  categoryId: "agent",
  data: { workspaceId: "w" },
};
const logger = { child: () => logger, warn: vi.fn(), error: vi.fn(), info: vi.fn() };
let service: PushService;
let request: ReturnType<typeof vi.fn<typeof fetch>>;
let revoke: ReturnType<typeof vi.fn>;

function tickets(...errors: Array<string | null>) {
  return Response.json({
    data: errors.map((error) =>
      error ? { status: "error", details: { error } } : { status: "ok", id: "ticket" },
    ),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  request = vi.fn<typeof fetch>();
  revoke = vi.fn();
  service = new PushService({
    logger: logger as unknown as pino.Logger,
    revokeToken: revoke,
    sendRequest: request,
  });
  logger.warn.mockClear();
});
afterEach(() => {
  service.dispose();
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

test("transient transport failure retries without losing payload or category", async () => {
  request.mockRejectedValueOnce(new Error("private token/url/body"));
  request.mockResolvedValueOnce(tickets(null));
  const sent = service.sendPush(["phone"], payload);
  await vi.advanceTimersByTimeAsync(1000);
  await sent;
  expect(request).toHaveBeenCalledTimes(2);
  expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toEqual([
    {
      to: "phone",
      title: "Finished",
      body: "Done",
      data: { workspaceId: "w" },
      sound: "default",
      priority: "high",
      categoryId: "agent",
      channelId: "default",
    },
  ]);
  expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("private token/url/body");
});

test.each([429, 500, 503])("HTTP %s retries respect Retry-After", async (status) => {
  request.mockResolvedValueOnce(new Response(null, { status, headers: { "retry-after": "3" } }));
  request.mockResolvedValueOnce(tickets(null));
  const sent = service.sendPush(["phone"], payload);
  await vi.advanceTimersByTimeAsync(2999);
  expect(request).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  await sent;
  expect(request).toHaveBeenCalledTimes(2);
});

test("HTTP-date Retry-After is bounded to one minute", async () => {
  request.mockResolvedValueOnce(
    new Response(null, {
      status: 429,
      headers: { "retry-after": new Date(Date.now() + 3600_000).toUTCString() },
    }),
  );
  request.mockResolvedValueOnce(tickets(null));
  const sent = service.sendPush(["phone"], payload);
  await vi.advanceTimersByTimeAsync(59_999);
  expect(request).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  await sent;
  expect(request).toHaveBeenCalledTimes(2);
});

test.each([400, 401, 403])(
  "HTTP %s is permanent and keeps the device registration",
  async (status) => {
    request.mockResolvedValue(new Response(null, { status }));
    await service.sendPush(["phone"], payload);
    expect(request).toHaveBeenCalledOnce();
    expect(revoke).not.toHaveBeenCalled();
  },
);

test("only rate-limited tickets retry; successful peers are not sent twice", async () => {
  request.mockResolvedValueOnce(
    tickets(null, "MessageRateExceeded", "InvalidCredentials", "DeviceNotRegistered"),
  );
  request.mockResolvedValueOnce(tickets(null));
  const sent = service.sendPush(["ok", "limited", "credentials", "invalid"], payload);
  await vi.advanceTimersByTimeAsync(1000);
  await sent;
  expect(
    JSON.parse(request.mock.calls[1][1]!.body as string).map(
      (message: { to: string }) => message.to,
    ),
  ).toEqual(["limited"]);
  expect(revoke.mock.calls).toEqual([["invalid"]]);
});

test.each([
  { data: [] },
  { data: [{ status: "unknown" }] },
  { data: [{ status: "ok" }, { status: "ok" }] },
])("malformed ticket response is permanent: %j", async (body) => {
  request.mockResolvedValue(Response.json(body));
  await service.sendPush(["phone"], payload);
  expect(request).toHaveBeenCalledOnce();
  expect(revoke).not.toHaveBeenCalled();
});

test("invalid JSON is permanent", async () => {
  request.mockResolvedValue(new Response("not JSON"));
  await service.sendPush(["phone"], payload);
  expect(request).toHaveBeenCalledOnce();
});

test("retry budget stops after five attempts and leaves no timers", async () => {
  request.mockRejectedValue(new Error("offline"));
  const sent = service.sendPush(["phone"], payload);
  await vi.runAllTimersAsync();
  await sent;
  expect(request).toHaveBeenCalledTimes(5);
  expect(logger.warn).toHaveBeenCalledWith(
    { category: "retry_budget_exhausted" },
    "Push delivery stopped",
  );
});

test("recipient authority is rechecked during backoff", async () => {
  let authorized = true;
  request.mockRejectedValue(new Error("offline"));
  const sent = service.sendPush(["phone"], payload, () => new Set(authorized ? ["phone"] : []));
  await vi.advanceTimersByTimeAsync(0);
  authorized = false;
  await vi.runAllTimersAsync();
  await sent;
  expect(request).toHaveBeenCalledOnce();
});

test("dispose cancels backoff and refuses future sends", async () => {
  request.mockRejectedValue(new Error("offline"));
  const sent = service.sendPush(["phone"], payload);
  await vi.advanceTimersByTimeAsync(0);
  service.dispose();
  await sent;
  await service.sendPush(["phone"], payload);
  expect(request).toHaveBeenCalledOnce();
});

test("dispose aborts in-flight HTTP and clears the request timeout", async () => {
  let signal: AbortSignal | undefined;
  request.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        signal = init?.signal as AbortSignal;
        signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      }),
  );
  const sent = service.sendPush(["phone"], payload);
  service.dispose();
  await sent;
  expect(signal?.aborted).toBe(true);
  expect(request).toHaveBeenCalledOnce();
});

test("timeouts have a finite retry budget", async () => {
  request.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
      }),
  );
  const sent = service.sendPush(["phone"], payload);
  await vi.runAllTimersAsync();
  await sent;
  expect(request).toHaveBeenCalledTimes(5);
});

test("batches respect the Expo limit and de-duplicate recipients", async () => {
  request.mockImplementation(async (_url, init) => {
    const messages = JSON.parse(init!.body as string);
    return tickets(...messages.map(() => null));
  });
  await service.sendPush(
    [...Array.from({ length: 101 }, (_, i) => `phone-${i}`), "phone-0"],
    payload,
  );
  expect(request.mock.calls.map(([, init]) => JSON.parse(init!.body as string).length)).toEqual([
    100, 1,
  ]);
});

test("pending retry work is bounded under a delivery burst", async () => {
  request.mockRejectedValue(new Error("offline"));
  const sent = Promise.all(
    Array.from({ length: 70 }, (_, i) => service.sendPush([`phone-${i}`], payload)),
  );
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(64);
  service.dispose();
  await sent;
  expect(logger.warn).toHaveBeenCalledWith(
    { category: "queue_full" },
    "Push delivery capacity reached",
  );
});

test("a push from a Bot asks iOS for its Notification Service Extension; others do not", async () => {
  // A fresh response per call: a body can be read once.
  request.mockImplementation(async () => tickets(null));
  await service.sendPush(["phone"], {
    ...payload,
    data: { workspaceId: "w", profile: "dot-1", botName: "Mira" },
  });
  await service.sendPush(["phone"], payload);
  const [bot] = JSON.parse(request.mock.calls[0][1]!.body as string);
  const [plain] = JSON.parse(request.mock.calls[1][1]!.body as string);
  expect(bot).toMatchObject({ mutableContent: true, data: { profile: "dot-1", botName: "Mira" } });
  expect(plain).not.toHaveProperty("mutableContent");
});
