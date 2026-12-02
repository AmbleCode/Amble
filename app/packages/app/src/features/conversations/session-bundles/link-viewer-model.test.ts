import { afterEach, expect, it, vi } from "vitest";
import {
  readSessionLinkFragment,
  openSessionLinkViewer,
  type SessionLinkViewerClient,
} from "./link-viewer-model";
import { serializeSessionBundle, type SessionBundle } from "./format";
const id = "a".repeat(32),
  secret = "s".repeat(43);
const fixture = (): SessionBundle => ({
  format: "amble-session-reference",
  version: 1,
  purpose: "human-review-only",
  exportedAt: new Date().toISOString(),
  title: "Snapshot",
  provider: "codex",
  model: null,
  transcript: [
    {
      kind: "assistant_message",
      timestamp: "now",
      text: "<script>steal()</script> ![remote](https://external.invalid/pixel)",
    },
  ],
  selection: { partial: true, description: "Selected messages" },
  workingTreeDiff: null,
  verification: [],
  redactions: 0,
});
afterEach(() => vi.useRealTimers());
it("reads reusable fragment without changing it so reload and copying the address remain valid", () => {
  const location = { hash: `#${secret}` };
  expect(readSessionLinkFragment(location)).toBe(secret);
  expect(readSessionLinkFragment(location)).toBe(secret);
  expect(location.hash).toBe(`#${secret}`);
});
it("resolves only a snapshot and removes it at its actual expiration", async () => {
  vi.useFakeTimers();
  const expiresAt = new Date(Date.now() + 1000).toISOString();
  const resolve = vi.fn(async () => ({
    bundle: serializeSessionBundle(fixture()),
    createdAt: new Date().toISOString(),
    expiresAt,
  }));
  const model = openSessionLinkViewer({ resolve });
  await model.load(id, secret);
  expect(resolve).toHaveBeenCalledWith({ id, secret, signal: expect.any(AbortSignal) });
  expect(model.getState().phase).toBe("ready");
  await vi.advanceTimersByTimeAsync(1000);
  expect(model.getState().phase).toBe("unavailable");
  model.close();
});
it.each(["close", "switch"])("does not reveal a late resolved snapshot after %s", async (kind) => {
  let release!: (value: { bundle: string; createdAt: string; expiresAt: string }) => void;
  const resolve = vi.fn<SessionLinkViewerClient["resolve"]>(
    () =>
      new Promise<{ bundle: string; createdAt: string; expiresAt: string }>((done) => {
        release = done;
      }),
  );
  const model = openSessionLinkViewer({ resolve });
  const work = model.load(id, secret);
  if (kind === "close") model.close();
  else await model.load("invalid", secret);
  expect(resolve.mock.calls[0][0].signal.aborted).toBe(true);
  release({
    bundle: serializeSessionBundle(fixture()),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 10000).toISOString(),
  });
  await work;
  expect(model.getState().phase).not.toBe("ready");
  model.close();
});
it("denies invalid, expired, malformed and revoked links and refresh clears previous content", async () => {
  const resolve = vi.fn(async () => ({
    bundle: serializeSessionBundle(fixture()),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 10000).toISOString(),
  }));
  const model = openSessionLinkViewer({ resolve });
  await model.load("invalid", secret);
  expect(resolve).not.toHaveBeenCalled();
  await model.load(id, secret);
  expect(model.getState().phase).toBe("ready");
  resolve.mockRejectedValueOnce(Error("revoked"));
  await model.load(id, secret);
  expect(model.getState().phase).toBe("unavailable");
  resolve.mockResolvedValueOnce({
    bundle: serializeSessionBundle(fixture()),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() - 1).toISOString(),
  });
  await model.load(id, secret);
  expect(model.getState().phase).toBe("unavailable");
  model.close();
});
