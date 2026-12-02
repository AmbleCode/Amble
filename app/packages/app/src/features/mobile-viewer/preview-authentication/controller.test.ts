import { expect, test, vi } from "vitest";
import { PreviewAuthenticationController } from "./controller";
import type { PreviewAuthResponse } from "@getpaseo/protocol/preview-authentication";
import type { PreviewAuthState } from "./contracts";
import { previewAuthMessage } from "./messages";
const id = "h".repeat(32),
  app = "a".repeat(32);
const reply = (
  state: PreviewAuthResponse["state"],
  extra: Partial<PreviewAuthResponse> = {},
): PreviewAuthResponse => ({
  type: "lyre.preview.auth.status",
  state,
  previewAuthentication: true,
  ...extra,
});
function fixture() {
  let clock = 1000000,
    intent = app;
  const states: PreviewAuthState[] = [];
  const start = vi.fn(),
    close = vi.fn();
  let returned = () => {};
  const prepare = vi.fn((_id: string, callback: () => void) => {
    returned = callback;
    return { start, close };
  });
  const control = vi.fn(async (input: { operation: string; attemptId?: string }) => {
    if (input.operation === "status")
      return reply(
        intent ? "intent" : "idle",
        intent ? { intent: { providerId: "google", appAttemptId: intent } } : {},
      );
    if (input.operation === "begin")
      return reply("pending", {
        attemptId: id,
        appAttemptId: intent,
        launchUrl: "https://auth.example.com/start?request=" + intent,
        remainingMs: 30000,
        expiresAt: 1,
        providerLabel: "Google",
        hostname: "auth.example.com",
      });
    return reply(input.operation === "complete" ? "returned" : "cancelled", { attemptId: id });
  });
  const controller = new PreviewAuthenticationController({ control }, { prepare }, () => clock);
  controller.subscribe((state) => states.push(state));
  return {
    controller,
    control,
    start,
    prepare,
    states,
    returned: () => returned(),
    clock: (now: number) => (clock = now),
    intent: (value: string) => (intent = value),
  };
}
test("an initial rejected status describes availability and recovers without a sign-in attempt", async () => {
  const f = fixture();
  f.intent("");
  f.control.mockRejectedValueOnce(new Error("private response content"));
  await f.controller.refresh();
  expect(f.states.at(-1)).toEqual({
    phase: "failed",
    code: "PREVIEW_AUTH_UNAVAILABLE",
    failureContext: "status",
  });
  expect(previewAuthMessage(f.states.at(-1)!, "App")).toBe(
    "Could not check preview sign-in availability. Amble will check again.",
  );
  expect(f.control.mock.calls.map(([input]) => input.operation)).toEqual(["status"]);
  expect(f.prepare).not.toHaveBeenCalled();
  expect(f.start).not.toHaveBeenCalled();
  await f.controller.refresh();
  expect(f.states.at(-1)).toEqual({ phase: "idle" });
  f.controller.close();
});
test("invalid initial status is a check failure, while an admitted intent keeps sign-in recovery", async () => {
  const f = fixture();
  f.control.mockResolvedValueOnce({ state: "invalid" } as unknown as PreviewAuthResponse);
  await f.controller.refresh();
  expect(f.states.at(-1)?.failureContext).toBe("status");
  f.control.mockImplementationOnce(async () =>
    reply("intent", { intent: { providerId: "google", appAttemptId: app } }),
  );
  f.control.mockRejectedValueOnce(new Error("PREVIEW_AUTH_UNAVAILABLE"));
  await f.controller.refresh();
  expect(f.states.at(-1)).toEqual({ phase: "failed", code: "PREVIEW_AUTH_UNAVAILABLE" });
  expect(previewAuthMessage(f.states.at(-1)!, "App")).toContain("Sign-in could not open or return");
  f.controller.close();
});
test("status failure during an owned attempt still retires and cancels that exact attempt", async () => {
  const f = fixture();
  await f.controller.refresh();
  f.controller.continue();
  f.control.mockRejectedValueOnce(new Error("PREVIEW_DISCONNECTED"));
  await f.controller.refresh();
  expect(f.states.at(-1)).toEqual({ phase: "failed", code: "PREVIEW_DISCONNECTED" });
  expect(f.control).toHaveBeenCalledWith({ operation: "cancel", attemptId: id });
  await f.controller.refresh();
  expect(f.prepare).toHaveBeenCalledTimes(1);
  expect(f.states.at(-1)?.phase).toBe("failed");
  f.controller.close();
});
test("prepares before gesture, launches synchronously, and returns only once to original attempt", async () => {
  const f = fixture();
  await f.controller.refresh();
  expect(f.start).not.toHaveBeenCalled();
  expect(f.states.at(-1)?.phase).toBe("ready");
  await f.controller.returned(id);
  expect(f.control).not.toHaveBeenCalledWith(
    expect.objectContaining({ operation: "complete" }),
    expect.anything(),
  );
  f.controller.continue();
  expect(f.start).toHaveBeenCalledTimes(1);
  await f.controller.returned("x".repeat(32));
  await f.controller.returned(id);
  await f.controller.returned(id);
  expect(f.states.at(-1)?.phase).toBe("returned");
  expect(f.control.mock.calls.filter(([v]) => v.operation === "complete")).toHaveLength(1);
  await f.controller.refresh();
  expect(f.prepare).toHaveBeenCalledTimes(1);
  expect(f.states.at(-1)?.phase).toBe("returned");
  f.controller.close();
});
test("device clock skew does not expire valid host duration, and polling cannot extend it", async () => {
  const f = fixture();
  await f.controller.refresh();
  f.clock(1010000);
  await f.controller.refresh();
  f.clock(1030001);
  await f.controller.refresh();
  expect(f.states.at(-1)?.phase).toBe("expired");
  await f.controller.refresh();
  await f.controller.refresh();
  expect(f.prepare).toHaveBeenCalledTimes(1);
  expect(f.states.at(-1)?.phase).toBe("expired");
  f.intent("b".repeat(32));
  await f.controller.refresh();
  expect(f.states.at(-1)?.phase).toBe("ready");
  expect(f.prepare).toHaveBeenCalledTimes(2);
  f.controller.close();
});
test("cancel suppresses retained old marker and a closed viewer ignores delayed replies", async () => {
  const f = fixture();
  await f.controller.refresh();
  await f.controller.cancel();
  await f.controller.refresh();
  expect(f.states.at(-1)?.phase).toBe("cancelled");
  expect(f.prepare).toHaveBeenCalledTimes(1);
  let resolve!: (value: PreviewAuthResponse) => void;
  f.intent("b".repeat(32));
  f.control.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
  const pending = f.controller.refresh();
  f.controller.close();
  resolve(reply("intent", { intent: { providerId: "google", appAttemptId: "b".repeat(32) } }));
  await pending;
  expect(f.prepare).toHaveBeenCalledTimes(1);
});
test("a winning completion cannot be described as cancelled by a stale Cancel press", async () => {
  const f = fixture();
  await f.controller.refresh();
  f.controller.continue();
  let resolve!: (value: PreviewAuthResponse) => void;
  f.control.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
  const pending = f.controller.returned(id);
  await f.controller.cancel();
  await f.controller.refresh();
  expect(f.states.at(-1)?.phase).toBe("returning");
  resolve(reply("returned"));
  await pending;
  expect(f.states.at(-1)?.phase).toBe("returned");
  expect(f.control.mock.calls.filter(([v]) => v.operation === "cancel")).toHaveLength(0);
  f.controller.close();
});
test("old host disables only authentication and launch failure preserves useful recovery", async () => {
  const f = fixture();
  f.control.mockResolvedValueOnce(reply("unavailable", { previewAuthentication: undefined }));
  await f.controller.refresh();
  expect(f.states.at(-1)?.phase).toBe("unavailable");
  await f.controller.refresh();
  f.start.mockImplementation(() => {
    throw new Error("PREVIEW_AUTH_BROWSER_BLOCKED");
  });
  f.controller.continue();
  expect(f.states.at(-1)).toEqual({ phase: "failed", code: "PREVIEW_AUTH_BROWSER_BLOCKED" });
  await f.controller.refresh();
  expect(f.prepare).toHaveBeenCalledTimes(1);
  f.controller.close();
});
