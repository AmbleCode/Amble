import { afterEach, expect, test, vi } from "vitest";
import { NativePreviewAuthenticationOwner } from "./native-owner";
const documentId = "d".repeat(32),
  appAttemptId = "a".repeat(32),
  attemptId = "h".repeat(32);
const intent = { documentId, appAttemptId, providerId: "google" };
const reply = (state: string, extra = {}) => ({
  type: "amble.preview.auth.status",
  state,
  previewAuthentication: true,
  ...extra,
});
const flush = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
const owners: NativePreviewAuthenticationOwner[] = [];
afterEach(() => {
  owners.forEach((owner) => owner.close());
  owners.length = 0;
  vi.useRealTimers();
});
function fixture() {
  vi.useFakeTimers();
  vi.setSystemTime(1000000);
  let valid = true;
  let nativeIntent = { ...intent };
  const prompt = vi.fn(),
    launch = vi.fn(async (_raw: string) => {}),
    complete = vi.fn(async (_raw: string) => {}),
    authorize = vi.fn(async () => {});
  const retire = vi.fn(
    (scope: { documentId: string; appAttemptId: string; cancelledNotification?: true }) => {
      if (
        scope.documentId === nativeIntent?.documentId &&
        scope.appAttemptId === nativeIntent?.appAttemptId &&
        !scope.cancelledNotification
      )
        nativeIntent = undefined as never;
    },
  );
  const request = vi.fn(async (input: { operation: string }) => {
    if (input.operation === "status") return reply("idle");
    if (input.operation === "begin")
      return reply("pending", {
        attemptId,
        appAttemptId: nativeIntent.appAttemptId,
        launchUrl: "https://auth.example.com/start",
        remainingMs: 30000,
        providerLabel: "Google",
        hostname: "auth.example.com",
      });
    return reply(input.operation === "complete" ? "returned" : "cancelled", {
      signal: {
        version: 1,
        appAttemptId: nativeIntent?.appAttemptId ?? appAttemptId,
        documentId,
        outcome: input.operation === "complete" ? "returned" : "cancelled",
        completion: { mode: "event", path: "/complete" },
        deadline: { issuedAt: 1, expiresAt: 30001 },
      },
    });
  });
  const owner = new NativePreviewAuthenticationOwner(
    {
      assertCurrent: () => {
        if (!valid) throw new Error("PREVIEW_AUTH_CHANGED");
      },
      request,
      authorize,
      prompt,
      launch,
      complete,
      retire,
    },
    "My app",
  );
  owners.push(owner);
  return {
    owner,
    prompt,
    launch,
    complete,
    authorize,
    retire,
    request,
    native: () => nativeIntent,
    replace: (next: typeof intent) => (nativeIntent = next),
    current: (value: boolean) => (valid = value),
  };
}
test("first adoption preserves real native capture; queued old scoped retirement leaves new capture available", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  expect(f.retire).not.toHaveBeenCalled();
  expect(f.native()).toEqual(intent);
  expect(JSON.parse(f.prompt.mock.calls.at(-1)![0]).phase).toBe("ready");
  const next = { ...intent, appAttemptId: "b".repeat(32) };
  f.replace(next);
  f.owner.accept(JSON.stringify(next));
  await flush();
  expect(f.retire).toHaveBeenCalledWith({ documentId, appAttemptId, attemptId });
  expect(f.native()).toEqual(next);
  f.owner.action("continue", attemptId);
  await flush();
  expect(f.launch).toHaveBeenCalledTimes(1);
});
test("owned departure defers return until authorization; ordinary suspension retires", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  f.owner.action("continue", attemptId);
  await flush();
  f.owner.suspend(true);
  f.owner.action("return", attemptId);
  await flush();
  expect(f.complete).not.toHaveBeenCalled();
  f.owner.resumed();
  await flush();
  expect(f.authorize).toHaveBeenCalledTimes(1);
  expect(f.complete).toHaveBeenCalledTimes(1);
  expect(JSON.parse(f.complete.mock.calls[0]![0]).localDeadlineAt).toBe(1030000);
  f.owner.documentChanged();
  expect(f.retire).toHaveBeenCalledWith({ documentId, appAttemptId, attemptId });
});
test("replacement during fresh authorization emits zero completion and a fresh intent can start", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  f.owner.action("continue", attemptId);
  await flush();
  let release!: () => void;
  f.authorize.mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
  f.owner.action("return", attemptId);
  await flush();
  f.owner.documentChanged();
  release();
  await flush();
  expect(f.complete).not.toHaveBeenCalled();
  const next = { ...intent, documentId: "e".repeat(32), appAttemptId: "b".repeat(32) };
  f.replace(next);
  f.owner.accept(JSON.stringify(next));
  await flush();
  expect(JSON.parse(f.prompt.mock.calls.at(-1)![0]).phase).toBe("ready");
});
test("polling preserves ready prompt and never extends a retired intent", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  const count = f.prompt.mock.calls.length;
  await vi.advanceTimersByTimeAsync(2000);
  expect(f.prompt).toHaveBeenCalledTimes(count);
  await vi.advanceTimersByTimeAsync(29000);
  expect(f.owner.canReturn(attemptId)).toBe(false);
  await flush();
  expect(f.request.mock.calls.filter(([input]) => input.operation === "begin")).toHaveLength(30);
  expect(JSON.parse(f.prompt.mock.calls.at(-1)![0]).phase).toBe("expired");
});
test("waits for native effect acknowledgement and ignores Cancel after return commits", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  f.owner.action("continue", attemptId);
  await flush();
  let release!: () => void;
  f.complete.mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
  f.owner.action("return", attemptId);
  await flush();
  expect(JSON.parse(f.prompt.mock.calls.at(-1)![0]).phase).toBe("returning");
  f.owner.action("cancel", attemptId);
  await flush();
  expect(f.retire).not.toHaveBeenCalled();
  release();
  await flush();
  expect(JSON.parse(f.prompt.mock.calls.at(-1)![0]).phase).toBe("returned");
  expect(f.retire).toHaveBeenCalledWith({ documentId, appAttemptId, attemptId });
});
test("failed native delivery retires its exact queued permit without claiming returned", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  f.owner.action("continue", attemptId);
  await flush();
  f.complete.mockRejectedValueOnce(new Error("PREVIEW_AUTH_CHANGED"));
  f.owner.action("return", attemptId);
  await flush();
  expect(JSON.parse(f.prompt.mock.calls.at(-1)![0]).phase).toBe("failed");
  expect(f.retire).toHaveBeenCalledWith({ documentId, appAttemptId, attemptId });
});

test("system-browser cancel during owned suspension seals return immediately and notifies only after fresh resume", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  f.owner.action("continue", attemptId);
  await flush();
  f.owner.suspend(true);
  f.owner.action("return", attemptId);
  f.owner.action("cancel", attemptId);
  expect(f.owner.canReturn(attemptId)).toBe(false);
  expect(f.retire).toHaveBeenCalledWith({
    documentId,
    appAttemptId,
    attemptId,
    cancelledNotification: true,
  });
  await flush();
  expect(f.request.mock.calls.filter(([input]) => input.operation === "cancel")).toHaveLength(1);
  expect(f.complete).not.toHaveBeenCalled();
  expect(f.authorize).not.toHaveBeenCalled();
  f.owner.action("return", attemptId);
  f.owner.resumed();
  await flush();
  expect(f.authorize).toHaveBeenCalledTimes(1);
  expect(f.complete).toHaveBeenCalledTimes(1);
  expect(JSON.parse(f.complete.mock.calls[0]![0]).signal.outcome).toBe("cancelled");
  expect(f.request.mock.calls.some(([input]) => input.operation === "complete")).toBe(false);
  expect(JSON.parse(f.prompt.mock.calls.at(-1)![0]).phase).toBe("cancelled");
  f.owner.action("continue", attemptId);
  f.owner.action("return", attemptId);
  await flush();
  expect(f.launch).toHaveBeenCalledTimes(1);
  expect(f.owner.canReturn(attemptId)).toBe(false);
});

test.each(["replacement", "expiry", "revocation", "suspension", "new-request"])(
  "deferred cancellation is discarded on %s during fresh authorization",
  async (change) => {
    const f = fixture();
    f.owner.accept(JSON.stringify(intent));
    await flush();
    f.owner.action("continue", attemptId);
    await flush();
    f.owner.suspend(true);
    f.owner.action("cancel", attemptId);
    await flush();
    let release!: () => void;
    f.authorize.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    f.owner.resumed();
    await flush();
    if (change === "replacement") f.owner.documentChanged();
    if (change === "expiry") await vi.advanceTimersByTimeAsync(30000);
    if (change === "revocation") f.current(false);
    if (change === "suspension") f.owner.suspend(true);
    if (change === "new-request") {
      const next = { ...intent, appAttemptId: "b".repeat(32) };
      f.replace(next);
      f.owner.accept(JSON.stringify(next));
    }
    release();
    await flush();
    expect(f.complete).not.toHaveBeenCalled();
    expect(f.owner.canReturn(attemptId)).toBe(false);
    if (change !== "new-request") {
      f.current(true);
      const next = { ...intent, documentId: "e".repeat(32), appAttemptId: "b".repeat(32) };
      f.replace(next);
      f.owner.accept(JSON.stringify(next));
      await flush();
    }
    expect(JSON.parse(f.prompt.mock.calls.at(-1)![0]).phase).toBe("ready");
  },
);

test("resume before delayed host cancel response delivers only cancelled after that response", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  f.owner.action("continue", attemptId);
  await flush();
  const original = f.request.getMockImplementation()!;
  let release!: (response: Awaited<ReturnType<typeof original>>) => void;
  f.request.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
  f.owner.suspend(true);
  f.owner.action("cancel", attemptId);
  f.owner.resumed();
  f.owner.action("return", attemptId);
  await flush();
  expect(f.complete).not.toHaveBeenCalled();
  release(await original({ operation: "cancel" }));
  await flush();
  expect(JSON.parse(f.complete.mock.calls[0]![0]).signal.outcome).toBe("cancelled");
  expect(f.request.mock.calls.some(([input]) => input.operation === "complete")).toBe(false);
});

test("an already queued old cancellation timeout cannot retire a new request's notification", async () => {
  const f = fixture();
  f.owner.accept(JSON.stringify(intent));
  await flush();
  f.owner.action("continue", attemptId);
  await flush();
  const timers = vi.spyOn(globalThis, "setTimeout");
  f.owner.suspend(true);
  f.owner.action("cancel", attemptId);
  const oldTimeout = timers.mock.calls.find(([, duration]) => duration === 30000)![0] as () => void;
  await flush();
  const next = { ...intent, appAttemptId: "b".repeat(32) };
  f.replace(next);
  f.owner.accept(JSON.stringify(next));
  await flush();
  f.owner.action("continue", attemptId);
  await flush();
  f.owner.suspend(true);
  f.owner.action("cancel", attemptId);
  await flush();
  const count = f.retire.mock.calls.length;
  oldTimeout();
  expect(f.retire).toHaveBeenCalledTimes(count);
  f.owner.resumed();
  await flush();
  expect(JSON.parse(f.complete.mock.calls[0]![0]).signal.appAttemptId).toBe(next.appAttemptId);
  expect(JSON.parse(f.complete.mock.calls[0]![0]).signal.outcome).toBe("cancelled");
  timers.mockRestore();
});
