import { expect, test, vi } from "vitest";
import { createIframePreviewAuthentication } from "./iframe-port";
const origin = "http://" + "a".repeat(48) + ".localhost:12345",
  intent = { providerId: "google", appAttemptId: "a".repeat(32), documentId: "d".repeat(32) },
  id = "h".repeat(32);
function replyState(operation: string) {
  if (operation === "status") return "idle";
  if (operation === "begin") return "pending";
  return "returned";
}
function fixture() {
  const owner = Object.assign(new EventTarget(), { location: { origin: "http://localhost:8081" } }),
    child = { postMessage: vi.fn() },
    frame = Object.assign(new EventTarget(), { contentWindow: child });
  const request = vi.fn(async (input: { operation: string }) => ({
    type: "amble.preview.auth.status",
    state: replyState(input.operation),
    previewAuthentication: true,
    ...(input.operation === "begin" ? { attemptId: id, remainingMs: 30000 } : {}),
    ...(input.operation === "complete"
      ? {
          signal: {
            version: 1,
            appAttemptId: intent.appAttemptId,
            outcome: "returned",
            completion: { mode: "event", path: "/complete" },
            deadline: { issuedAt: 1, expiresAt: 10000 },
          },
        }
      : {}),
  }));
  const auth = createIframePreviewAuthentication(origin, request, owner as never);
  auth.attach(frame as never);
  const emit = (data: unknown, eventOrigin = origin, source: unknown = child) =>
    owner.dispatchEvent(Object.assign(new Event("message"), { data, origin: eventOrigin, source }));
  return { auth, request, frame, child, emit };
}
test("Metro helper detection is available without UA and only exact main-frame source/origin admits intent", async () => {
  const f = fixture();
  f.emit({ type: "amble:preview-auth:hello" });
  expect(f.child.postMessage).toHaveBeenCalledWith(
    { type: "amble:preview-auth:capability", version: 1, parentOrigin: "http://localhost:8081" },
    origin,
  );
  f.emit({ type: "amble:preview-auth:intent", intent }, "https://other.example.com");
  f.emit({ type: "amble:preview-auth:intent", intent }, origin, {});
  expect((await f.auth.port.control({ operation: "status" })).state).toBe("idle");
  f.emit({ type: "amble:preview-auth:intent", intent });
  expect(await f.auth.port.control({ operation: "status" })).toEqual({
    type: "amble.preview.auth.status",
    previewAuthentication: true,
    state: "intent",
    intent: { providerId: "google", appAttemptId: intent.appAttemptId },
  });
  await f.auth.port.control({
    operation: "begin",
    intent: { providerId: "google", appAttemptId: intent.appAttemptId },
  });
  await f.auth.port.control({ operation: "complete", attemptId: id });
  expect(f.child.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ type: "amble:preview-auth:signal", documentId: intent.documentId }),
    origin,
  );
  f.auth.close();
});
test("ordinary iframe load retires pending attempt and denies late completion to replacement document", async () => {
  const f = fixture();
  f.emit({ type: "amble:preview-auth:intent", intent });
  await f.auth.port.control({
    operation: "begin",
    intent: { providerId: "google", appAttemptId: intent.appAttemptId },
  });
  let resolve!: (value: unknown) => void;
  f.request.mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
  const completing = f.auth.port.control({ operation: "complete", attemptId: id });
  f.frame.dispatchEvent(new Event("load"));
  resolve({ type: "amble.preview.auth.status", state: "returned", previewAuthentication: true });
  await expect(completing).rejects.toThrow("PREVIEW_AUTH_CHANGED");
  expect(
    f.child.postMessage.mock.calls.filter(
      ([message]) => message.type === "amble:preview-auth:signal",
    ),
  ).toHaveLength(0);
  expect(f.request).toHaveBeenCalledWith({ operation: "cancel", attemptId: id });
  f.emit({
    type: "amble:preview-auth:intent",
    intent: { ...intent, appAttemptId: "b".repeat(32), documentId: "e".repeat(32) },
  });
  expect((await f.auth.port.control({ operation: "status" })).state).toBe("intent");
  f.auth.close();
});
