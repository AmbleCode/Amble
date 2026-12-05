import { afterEach, describe, expect, it, vi } from "vitest";
import { createRemoteInferenceServer } from "./inference-server.js";
import { RemoteModelError } from "./broker.js";
import { request as httpRequest } from "node:http";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
const tool = {
  type: "function",
  function: { name: "read_file", description: "Read a file", parameters: { type: "object" } },
};
const body = {
  model: "borrowed",
  messages: [{ role: "user", content: "Read the project" }],
  tools: [tool],
};
async function setup(overrides: Partial<Parameters<typeof createRemoteInferenceServer>[0]> = {}) {
  const lifetime = new AbortController();
  const authorize = vi.fn(async () => {});
  const complete = vi.fn(async () => ({
    text: "",
    toolCalls: [{ id: "call1", name: "read_file", arguments: '{"path":"index.ts"}' }],
  }));
  const endpoint = await createRemoteInferenceServer({
    model: "borrowed",
    signal: lifetime.signal,
    authorize,
    complete,
    ...overrides,
  });
  cleanups.push(endpoint.close);
  const headers = {
    Authorization: `Bearer ${endpoint.apiKey}`,
    "Content-Type": "application/json",
  };
  const post = (value: unknown = body) =>
    fetch(`${endpoint.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(value),
    });
  return { ...endpoint, headers, post, authorize, complete, lifetime };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

it("gateway catalogs admit only current source-owned models and pass the exact selected model", async () => {
  let models = ["model-a", "model-b"];
  const s = await setup({ models: async () => models });
  const listed = await fetch(`${s.baseUrl}/models`, { headers: s.headers });
  expect(await listed.json()).toMatchObject({ data: [{ id: "model-a" }, { id: "model-b" }] });
  expect((await s.post({ ...body, model: "model-b" })).status).toBe(200);
  expect(s.complete).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.any(AbortSignal),
    "model-b",
  );
  models = ["model-a"];
  expect((await s.post({ ...body, model: "model-b" })).status).toBe(403);
  expect(s.complete).toHaveBeenCalledTimes(1);
});

function postIncompleteBody(s: { baseUrl: string; headers: Record<string, string> }) {
  return new Promise<{ status: number | undefined; text: string }>((resolve, reject) => {
    const request = httpRequest(
      `${s.baseUrl}/chat/completions`,
      { method: "POST", headers: s.headers },
      (reply) => {
        let text = "";
        reply.setEncoding("utf8");
        reply.on("data", (part) => {
          text += part;
        });
        reply.on("end", () => resolve({ status: reply.statusCode, text }));
        reply.on("error", reject);
      },
    );
    request.on("error", reject);
    request.write('{"model":"borrowed",');
    // Deliberately leave the body open. The endpoint owns finishing this response.
  });
}

describe("session-owned native inference endpoint", () => {
  it("authenticates before parsing or authorizing, and exposes only its pinned model", async () => {
    const s = await setup();
    const unauthorized = await fetch(`${s.baseUrl}/chat/completions`, {
      method: "POST",
      body: "{",
    });
    expect(unauthorized.status).toBe(401);
    expect(s.authorize).not.toHaveBeenCalled();
    const models = await fetch(`${s.baseUrl}/models`, { headers: s.headers });
    expect(await models.json()).toMatchObject({ data: [{ id: "borrowed" }] });
    expect((await s.post({ ...body, model: "some-other-computer" })).status).toBe(403);
    expect(s.complete).not.toHaveBeenCalled();
  });
  it("preserves native calls and tool history across the bounded protocol", async () => {
    const s = await setup();
    const response = await s.post({
      ...body,
      messages: [
        {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: "prior",
              type: "function",
              function: { name: "read_file", arguments: '{"path":"before.ts"}' },
            },
          ],
        },
        { role: "tool", tool_call_id: "prior", content: "previous output" },
      ],
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            role: "assistant",
            tool_calls: [{ id: "call1", type: "function", function: { name: "read_file" } }],
          },
        },
      ],
    });
    expect(s.complete.mock.calls[0]?.[0]).toMatchObject({
      messages: [
        { role: "assistant", content: "", toolCalls: [{ id: "prior", name: "read_file" }] },
        { role: "tool", toolCallId: "prior", content: "previous output" },
      ],
      tools: [{ name: "read_file" }],
    });
  });
  it("publishes complete SSE function deltas and a completed stream", async () => {
    const s = await setup();
    const response = await s.post({ ...body, stream: true });
    const text = await response.text();
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(text).toContain('"index":0,"id":"call1"');
    expect(text).toContain('"finish_reason":"tool_calls"');
    expect(text.endsWith("data: [DONE]\n\n")).toBe(true);
  });
  it.each(["missing", "duplicate", "non-object", "malformed"])(
    "rejects %s source tool data",
    async (kind) => {
      const call = {
        id: "call1",
        name: kind === "missing" ? "bash" : "read_file",
        arguments: ({ "non-object": "[]", malformed: "{" } as Record<string, string>)[kind] ?? "{}",
      };
      const s = await setup({
        complete: async () => ({
          text: "secret source response",
          toolCalls: kind === "duplicate" ? [call, call] : [call],
        }),
      });
      const response = await s.post();
      expect(response.status).toBe(502);
      expect(await response.text()).not.toContain("secret source response");
    },
  );
  it("enforces body bounds and does not echo invalid input", async () => {
    const s = await setup();
    const response = await s.post({
      ...body,
      messages: [{ role: "user", content: "private".repeat(100000) }],
    });
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("private");
    expect(s.complete).not.toHaveBeenCalled();
  });
  it("accepts native multi-part text and refuses unsupported media", async () => {
    const s = await setup();
    expect(
      (
        await s.post({
          ...body,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: "first" },
                { type: "text", text: "second" },
              ],
            },
          ],
        })
      ).status,
    ).toBe(200);
    expect(s.complete.mock.calls[0]?.[0]).toMatchObject({
      messages: [{ content: "first\nsecond" }],
    });
    expect(
      (
        await s.post({
          ...body,
          messages: [
            { role: "user", content: [{ type: "image_url", image_url: { url: "data:private" } }] },
          ],
        })
      ).status,
    ).toBe(403);
    expect(s.complete).toHaveBeenCalledOnce();
  });
  it("bounds native advisory descriptions without changing tool names or schemas", async () => {
    const s = await setup();
    expect(
      (
        await s.post({
          ...body,
          tools: [{ ...tool, function: { ...tool.function, description: "d".repeat(5000) } }],
        })
      ).status,
    ).toBe(200);
    expect(s.complete.mock.calls[0]?.[0]).toMatchObject({
      tools: [
        { name: "read_file", description: "d".repeat(4000), parameters: tool.function.parameters },
      ],
    });
  });
  it("rechecks permission before delivering a late result", async () => {
    let permitted = true;
    const s = await setup({
      authorize: async () => {
        if (!permitted) throw new RemoteModelError("REMOTE_MODEL_DENIED");
      },
      complete: async () => {
        permitted = false;
        return { text: "private result" };
      },
    });
    const response = await s.post();
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("private result");
  });
  it("cancels active inference and closes the listener with the session", async () => {
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    let sourceSignal: AbortSignal | undefined;
    const s = await setup({
      complete: async (_input, signal) => {
        sourceSignal = signal;
        started();
        return await new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }),
        );
      },
    });
    const pending = s.post().catch(() => undefined);
    await ready;
    const queued = s.post().catch(() => undefined);
    await vi.waitFor(() => expect(s.authorize).toHaveBeenCalledTimes(5));
    s.lifetime.abort();
    await Promise.all([pending, queued]);
    expect(sourceSignal?.aborted).toBe(true);
    await expect(fetch(`${s.baseUrl}/models`, { headers: s.headers })).rejects.toThrow();
  });
  it("refuses to start for an already revoked lifetime", async () => {
    const lifetime = new AbortController();
    lifetime.abort();
    await expect(setup({ signal: lifetime.signal })).rejects.toThrow();
  });

  it("queues overlapping native requests in order and never overlaps source inference", async () => {
    const first = deferred<{ text: string }>();
    const complete = vi.fn(async (input) =>
      input.messages[0].content === "first" ? first.promise : { text: input.messages[0].content },
    );
    const s = await setup({ complete });
    const post = (text: string) =>
      s.post({ model: "borrowed", messages: [{ role: "user", content: text }] });
    const a = post("first");
    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());
    const b = post("second");
    await vi.waitFor(() => expect(s.authorize).toHaveBeenCalledTimes(5));
    const c = post("third");
    await vi.waitFor(() => expect(s.authorize).toHaveBeenCalledTimes(7));
    expect(complete).toHaveBeenCalledOnce();
    first.resolve({ text: "first" });
    expect((await Promise.all([a, b, c])).map((r) => r.status)).toEqual([200, 200, 200]);
    expect(complete.mock.calls.map(([input]) => input.messages[0].content)).toEqual([
      "first",
      "second",
      "third",
    ]);
  });

  it("bounds admission to one active and seven waiting requests", async () => {
    const first = deferred<{ text: string }>();
    const complete = vi.fn(async () => first.promise);
    const s = await setup({ complete });
    const pending = [s.post()];
    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());
    pending.push(...Array.from({ length: 7 }, () => s.post()));
    await vi.waitFor(() => expect(s.authorize).toHaveBeenCalledTimes(17));
    const overflow = await s.post();
    expect(overflow.status).toBe(429);
    expect(await overflow.json()).toMatchObject({ error: { code: "REMOTE_MODEL_BUSY" } });
    s.cancelPending();
    first.resolve({ text: "late" });
    expect((await Promise.all(pending)).map((r) => r.status)).toEqual(Array(8).fill(502));
    expect(complete).toHaveBeenCalledOnce();
  });

  it("rechecks live authority when a queued request reaches the source", async () => {
    let allowed = true;
    const first = deferred<{ text: string }>();
    const complete = vi.fn(async () => first.promise);
    const authorize = vi.fn(async () => {
      if (!allowed) throw new RemoteModelError("REMOTE_MODEL_DENIED");
    });
    const s = await setup({ complete, authorize });
    const a = s.post();
    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());
    const b = s.post();
    const c = s.post();
    await vi.waitFor(() => expect(authorize).toHaveBeenCalledTimes(7));
    allowed = false;
    first.resolve({ text: "private late result" });
    for (const response of await Promise.all([a, b, c])) {
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain("private late result");
    }
    expect(complete).toHaveBeenCalledOnce();
  });

  it("removes disconnected queued requests without blocking the next request", async () => {
    const first = deferred<{ text: string }>();
    const complete = vi.fn(async () =>
      complete.mock.calls.length === 1 ? first.promise : { text: "next" },
    );
    const s = await setup({ complete });
    const a = s.post();
    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());
    const disconnected = new AbortController();
    const b = fetch(`${s.baseUrl}/chat/completions`, {
      method: "POST",
      headers: s.headers,
      body: JSON.stringify(body),
      signal: disconnected.signal,
    }).catch(() => undefined);
    await vi.waitFor(() => expect(s.authorize).toHaveBeenCalledTimes(5));
    disconnected.abort();
    await b;
    const c = s.post();
    await vi.waitFor(() => expect(s.authorize).toHaveBeenCalledTimes(7));
    first.resolve({ text: "first" });
    expect((await Promise.all([a, c])).map((r) => r.status)).toEqual([200, 200]);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("releases the queue after a source failure", async () => {
    const first = deferred<{ text: string }>();
    const complete = vi.fn(async () => {
      if (complete.mock.calls.length === 1) {
        await first.promise;
        throw new Error("source failed");
      }
      return { text: "recovered" };
    });
    const s = await setup({ complete });
    const a = s.post();
    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());
    const b = s.post();
    await vi.waitFor(() => expect(s.authorize).toHaveBeenCalledTimes(5));
    first.resolve({ text: "" });
    expect((await Promise.all([a, b])).map((r) => r.status)).toEqual([502, 200]);
  });

  it("bounds the complete request lifetime and cancels source work at the deadline", async () => {
    let sourceSignal: AbortSignal | undefined;
    const s = await setup({
      timeoutMs: 250,
      complete: async (_input, signal) => {
        sourceSignal = signal;
        return new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
        );
      },
    });
    const response = await s.post();
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: "REMOTE_MODEL_TIMEOUT" } });
    expect(sourceSignal?.aborted).toBe(true);
  });

  it("times out an incomplete authenticated body without waiting for Node's body timeout", async () => {
    const s = await setup({ timeoutMs: 150 });
    const response = await postIncompleteBody(s);
    expect(response.status).toBe(502);
    expect(response.text).toContain("REMOTE_MODEL_TIMEOUT");
    expect(s.complete).not.toHaveBeenCalled();
    expect((await s.post()).status).toBe(200);
  });

  it("times out stalled authorization and never starts source work when it later resolves", async () => {
    const authorization = deferred<void>();
    const s = await setup({ timeoutMs: 150, authorize: () => authorization.promise });
    const response = await s.post();
    expect(response.status).toBe(502);
    expect(await response.text()).toContain("REMOTE_MODEL_TIMEOUT");
    authorization.resolve();
    await Promise.resolve();
    expect(s.complete).not.toHaveBeenCalled();
    expect((await s.post()).status).toBe(200);
  });

  it("expires queued requests without starting them while a source ignores cancellation", async () => {
    const source = deferred<{ text: string }>();
    const complete = vi.fn(async () => source.promise);
    const s = await setup({ timeoutMs: 200, complete });
    const a = s.post();
    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());
    const b = s.post();
    await vi.waitFor(() => expect(s.authorize).toHaveBeenCalledTimes(5));
    for (const response of await Promise.all([a, b])) {
      expect(response.status).toBe(502);
      expect(await response.text()).toContain("REMOTE_MODEL_TIMEOUT");
    }
    expect(complete).toHaveBeenCalledOnce();
    source.resolve({ text: "ignored late output" });
    expect((await s.post()).status).toBe(200);
    expect(complete).toHaveBeenCalledTimes(2);
  });
});
