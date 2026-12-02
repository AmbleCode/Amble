import { describe, expect, test, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { readContextJson } from "./index.js";

const input = { provider: "Example", url: "https://example.com/api", authorization: "fake-secret" };
describe("bounded provider transport", () => {
  test("real HTTP transport reads JSON and refuses redirects without forwarding a credential", async () => {
    const requests: string[] = [];
    const server = createServer((request, response) => {
      requests.push(request.url!);
      expect(request.headers.authorization).toBe("fake-secret");
      if (request.url === "/redirect") {
        response.writeHead(302, { location: "/credential-sink" });
        response.end();
      } else {
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ ok: true }));
      }
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing fixture port");
    const origin = `http://127.0.0.1:${address.port}`;
    try {
      await expect(readContextJson({ ...input, url: `${origin}/json` })).resolves.toEqual({
        ok: true,
      });
      await expect(readContextJson({ ...input, url: `${origin}/redirect` })).rejects.toMatchObject({
        code: "unreachable",
      });
      expect(requests).toEqual(["/json", "/redirect"]);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        }),
      );
    }
  });
  test.each([
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [429, "rate_limited"],
    [500, "invalid_response"],
    [302, "invalid_response"],
  ])("sanitizes HTTP %s", async (status, code) => {
    const response = new Response("fake-secret", {
      status: Number(status),
      headers: { location: "https://evil.test" },
    });
    const fetchImpl = vi.fn<typeof fetch>(async () => response);
    await expect(readContextJson({ ...input, fetchImpl })).rejects.toMatchObject({ code });
    expect(response.bodyUsed).toBe(true);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
  test("sanitizes network exceptions", async () => {
    await expect(
      readContextJson({
        ...input,
        fetchImpl: async () => {
          throw new Error("fake-secret");
        },
      }),
    ).rejects.toMatchObject({
      code: "unreachable",
      message: "Example could not be reached. Try again.",
    });
  });
  test.each(["not JSON", "x".repeat(1_048_577)])(
    "rejects invalid or oversized bodies without echoing them",
    async (body) => {
      await expect(
        readContextJson({ ...input, fetchImpl: async () => new Response(body) }),
      ).rejects.toMatchObject({ code: "invalid_response" });
    },
  );
  test("cancels a caller-aborted fetch and never sends a pre-aborted request", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(
      readContextJson({ ...input, signal: controller.signal, fetchImpl }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  test("sets a timeout signal and combines caller cancellation", async () => {
    const controller = new AbortController();
    let received: AbortSignal | null | undefined;
    const fetchImpl: typeof fetch = async (_url, init) => {
      received = init?.signal;
      return new Promise<Response>((_resolve, reject) =>
        received?.addEventListener("abort", () => reject(received?.reason), { once: true }),
      );
    };
    const pending = readContextJson({ ...input, signal: controller.signal, fetchImpl });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(received?.aborted).toBe(true);
  });
  test("aborts a stalled body even when its underlying cancellation never finishes", async () => {
    const controller = new AbortController();
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    const body = new ReadableStream<Uint8Array>({ cancel });
    const response = new Response(body);
    const pending = readContextJson({
      ...input,
      signal: controller.signal,
      fetchImpl: async () => response,
    });
    await vi.waitFor(() => expect(body.locked).toBe(true));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
  }, 1000);
  test("keeps the request deadline while reading a stalled body", async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    try {
      const pending = readContextJson({ ...input, fetchImpl: async () => new Response(body) });
      await vi.waitFor(() => expect(body.locked).toBe(true));
      deadline.abort(new DOMException("Deadline expired", "TimeoutError"));
      await expect(pending).rejects.toMatchObject({ code: "unreachable" });
      expect(timeout).toHaveBeenCalledWith(15_000);
      expect(cancel).toHaveBeenCalledOnce();
    } finally {
      timeout.mockRestore();
    }
  }, 1000);
  test("does not wait on error-body cleanup before reporting an HTTP denial", async () => {
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    await expect(
      readContextJson({
        ...input,
        fetchImpl: async () => new Response(new ReadableStream({ cancel }), { status: 401 }),
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
    expect(cancel).toHaveBeenCalledOnce();
  }, 1000);
});
