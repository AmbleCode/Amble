import { afterEach, expect, test, vi } from "vitest";
import { pairDirectHost } from "./direct-pairing";
import { requestDirectOwner } from "@getpaseo/client/internal/owner-nearby";
vi.mock("@/features/remote-routes/remote-access/client", () => ({ requestDirectOwner: vi.fn() }));
const requestDirectPairing = (baseUrl: string, signal?: AbortSignal) =>
  requestDirectOwner({ baseUrl }, signal);

afterEach(() => vi.unstubAllGlobals());

test("legacy code-only network pairing fails before transmitting credentials", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  for (const endpoint of ["http://192.168.1.10:6777", "https://192.168.1.10:6777"])
    await expect(pairDirectHost(endpoint, "123456")).rejects.toThrow("OWNER_REPAIR_REQUIRED");
  expect(fetcher).not.toHaveBeenCalled();
});
test("requesting a host prompt sends no code and accepts only the bounded acknowledgement", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{"requested":true}', { status: 202 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(requestDirectPairing("http://192.168.1.10:6777")).resolves.toBeUndefined();
  expect(String(fetcher.mock.calls[0][0])).toBe(
    "http://192.168.1.10:6777/api/direct-pairing/request",
  );
  expect(fetcher.mock.calls[0][1]).toMatchObject({ method: "POST", body: "{}", redirect: "error" });
  fetcher.mockResolvedValue(new Response('{"requested":true,"code":"123456"}', { status: 202 }));
  await expect(requestDirectPairing("http://192.168.1.10:6777")).rejects.toThrow(
    "PAIRING_REQUEST_FAILED",
  );
  fetcher.mockResolvedValue(new Response("x".repeat(257), { status: 202 }));
  await expect(requestDirectPairing("http://192.168.1.10:6777")).rejects.toThrow(
    "PAIRING_REQUEST_FAILED",
  );
});

test("request rate limits and cancellation remain recoverable without disclosing server details", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response("private details", { status: 429 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(requestDirectPairing("http://192.168.1.10:6777")).rejects.toThrow(
    "OWNER_PAIRING_RATE_LIMITED",
  );
  const controller = new AbortController();
  controller.abort();
  fetcher.mockClear();
  await expect(requestDirectPairing("http://192.168.1.10:6777", controller.signal)).rejects.toThrow(
    "PAIRING_REQUEST_CANCELLED",
  );
  expect(fetcher).not.toHaveBeenCalled();
});

test("notification rejects public, credential-bearing and substituted endpoints before networking", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  for (const base of [
    "https://192.168.1.20:6792",
    "http://8.8.8.8:6792",
    "http://user:password@192.168.1.20:6792",
    "http://192.168.1.20:6792/other",
    "http://192.168.1.20:6792/?code=123456",
  ]) {
    await expect(requestDirectPairing(base)).rejects.toThrow();
  }
  expect(fetcher).not.toHaveBeenCalled();
});

test("oversized streamed acknowledgements are cancelled without reading the entire response", async () => {
  const cancelled = vi.fn();
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(200));
      },
      cancel: cancelled,
    },
    { highWaterMark: 0 },
  );
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(stream, { status: 202 })));
  await expect(requestDirectPairing("http://192.168.1.20:6792")).rejects.toThrow(
    "PAIRING_REQUEST_FAILED",
  );
  expect(pulled).toBe(2);
  expect(cancelled).toHaveBeenCalledOnce();
});
