import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RemoteStreamEngine } from "./remote-engine.js";
import type { StreamEnginePrivacyCurtainRequest } from "@getpaseo/protocol/stream-engine";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function rig(capable = true) {
  const requests: StreamEnginePrivacyCurtainRequest[] = [];
  const engine = new RemoteStreamEngine(
    {
      sources: [],
      desktopScreens: [{ id: "screen", label: "Screen", width: 1280, height: 720 }],
      capabilities: {
        encoders: ["software"],
        ...(capable ? { privacyCurtain: true as const } : {}),
      },
    },
    {
      send: (message) => {
        if (message.type === "stream.engine.privacy-curtain.request") requests.push(message);
      },
    },
  );
  return { engine, requests };
}

test("a host that never advertised the capability is never sent a request", async () => {
  const { engine, requests } = rig(false);
  expect(engine.privacyCurtainAvailable()).toBe(false);
  expect(await engine.privacyCurtain("engage")).toMatchObject({
    status: "denied",
    reason: "unsupported",
  });
  engine.releasePrivacyCurtain();
  expect(requests).toEqual([]);
});

test("the engine answer settles the request and a forged request id is ignored", async () => {
  const { engine, requests } = rig();
  const pending = engine.privacyCurtain("engage");
  expect(requests).toHaveLength(1);
  engine.handlePrivacyCurtainResponse({
    type: "stream.engine.privacy-curtain.response",
    payload: { requestId: "someone-else", result: { status: "applied", active: true } },
  });
  engine.handlePrivacyCurtainResponse({
    type: "stream.engine.privacy-curtain.response",
    payload: { requestId: requests[0]!.requestId, result: { status: "applied", active: true } },
  });
  expect(await pending).toEqual({ status: "applied", active: true });
});

test("only one request is outstanding, and a silent engine ends as unknown without a retry", async () => {
  const { engine, requests } = rig();
  const first = engine.privacyCurtain("engage");
  expect(await engine.privacyCurtain("status")).toMatchObject({ reason: "unavailable" });
  await vi.advanceTimersByTimeAsync(9_000);
  expect(await first).toMatchObject({ status: "denied", reason: "unknown" });
  expect(requests).toHaveLength(1);
});

test("a quiet release is sent without waiting, and disposing settles a pending request as revoked", async () => {
  const { engine, requests } = rig();
  engine.releasePrivacyCurtain();
  expect(requests.map((request) => request.action)).toEqual(["release"]);
  const pending = engine.privacyCurtain("engage");
  engine.dispose();
  expect(await pending).toMatchObject({ status: "denied", code: "STREAM_REVOKED" });
});
