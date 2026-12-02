import { describe, expect, test } from "vitest";
import { requestLocalModelJson } from "./http.js";

const fakeFetch =
  (response: Response): typeof fetch =>
  async (_input, init) => {
    expect(init?.redirect).toBe("error");
    return response;
  };

describe("requestLocalModelJson", () => {
  test("sends JSON, authorization, and preserves HTTP status", async () => {
    let seen: RequestInit | undefined;
    const result = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      apiKey: "secret",
      timeoutMs: 100,
      body: { model: "one" },
      fetch: async (_url, init) => {
        seen = init;
        return new Response(JSON.stringify({ ok: false }), {
          status: 401,
          headers: { "x-test": "yes" },
        });
      },
    });
    expect(seen?.method).toBe("POST");
    expect(new Headers(seen?.headers).get("authorization")).toBe("Bearer secret");
    expect(result.status).toBe(401);
    expect(result.headers.get("x-test")).toBe("yes");
    expect(result.body).toEqual({ ok: false });
  });

  test("rejects malformed JSON and arrays", async () => {
    const malformed = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      timeoutMs: 100,
      fetch: fakeFetch(new Response("{oops", { status: 200 })),
    });
    const array = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      timeoutMs: 100,
      fetch: fakeFetch(new Response("[]", { status: 200 })),
    });
    const empty = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      timeoutMs: 100,
      fetch: fakeFetch(new Response("", { status: 200 })),
    });
    expect(malformed.error?.code).toBe("LOCAL_MODEL_INVALID_RESPONSE");
    expect(array.error?.code).toBe("LOCAL_MODEL_INVALID_RESPONSE");
    expect(empty.error?.code).toBe("LOCAL_MODEL_INVALID_RESPONSE");
  });

  test("caps a response across multiple chunks and cancels its reader", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(700_000));
        controller.enqueue(new Uint8Array(700_000));
      },
      cancel() {
        cancelled = true;
      },
    });
    const result = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      timeoutMs: 500,
      fetch: fakeFetch(new Response(stream, { status: 200 })),
    });
    expect(result.error?.code).toBe("LOCAL_MODEL_RESPONSE_TOO_LARGE");
    expect(cancelled).toBe(true);
  });

  test("times out stalled headers and stalled bodies", async () => {
    const headers = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      timeoutMs: 10,
      fetch: async () => await new Promise<Response>(() => undefined),
    });
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull() {},
      cancel() {
        cancelled = true;
      },
    });
    const bodyResult = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      timeoutMs: 10,
      fetch: fakeFetch(new Response(body, { status: 200 })),
    });
    expect(headers.status).toBe(0);
    expect(headers.error?.code).toBe("LOCAL_MODEL_TIMEOUT");
    expect(bodyResult.error?.code).toBe("LOCAL_MODEL_TIMEOUT");
    expect(cancelled).toBe(true);
  });

  test("rejects URL credential components and ignored redirects", async () => {
    const credentialUrl = await requestLocalModelJson({
      url: "http://user:pass@127.0.0.1/test?token=secret",
      timeoutMs: 100,
      fetch: fakeFetch(new Response("{}")),
    });
    const redirect = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      timeoutMs: 100,
      fetch: fakeFetch(new Response("", { status: 302, headers: { location: "http://other" } })),
    });
    expect(credentialUrl.status).toBe(0);
    expect(redirect.status).toBe(302);
    expect(redirect.error?.code).toBe("LOCAL_MODEL_INVALID_RESPONSE");
  });

  test("denies redirects and returns a transport diagnostic", async () => {
    const result = await requestLocalModelJson({
      url: "http://127.0.0.1/test",
      timeoutMs: 100,
      fetch: async (_url, init) => {
        expect(init?.redirect).toBe("error");
        throw new TypeError("redirect disallowed");
      },
    });
    expect(result.status).toBe(0);
    expect(result.error?.code).toBe("LOCAL_MODEL_OFFLINE");
  });
});
