import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createOpencodeClient } from "@opencode-ai/sdk/v2/client";
import { expect, test } from "vitest";

import { createTestLogger } from "../../../test-utils/test-logger.js";
import { OpenCodeAgentClient } from "./opencode-agent.js";
import {
  OpenCodeEventConsumer,
  type OpenCodeEventConsumerTiming,
} from "./opencode/event-consumer.js";
import { OpenCodeServerManager } from "./opencode/server-manager.js";

// These cases drive the real legacy client over a real HTTP upstream, so the
// events below are translated by the production translator and assembled by the
// production runProviderTurn. Each text part is completed through
// `message.part.updated`, which is what makes the translator emit that part's
// unemitted suffix; nothing here states the expected final text.

function deferred(): { promise: Promise<void>; release: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/**
 * `finalText` is what a caller parses as one answer. The translator emits one
 * assistant_message per text part, each holding only that part's unemitted
 * suffix, so an answer split across parts must be reassembled; a structured
 * emission is a whole-message value that must instead replace, and must not be
 * concatenated onto prose. These cases drive the real session over a real HTTP
 * upstream, so the parts are produced by the production translator and joined by
 * the production runProviderTurn.
 */
test("keeps every text part of one assistant message as a single answer", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return one JSON object.");
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, completedTextRecord("msg-1", "part-1", '{"text":'));
    upstream.send(0, completedTextRecord("msg-1", "part-2", '"done"}'));
    upstream.send(0, idleRecord());

    // Two parts of one message arrived as two suffix items; the answer is both.
    expect((await run).finalText).toBe('{"text":"done"}');
  } finally {
    await close();
  }
});

test("reassembles a streamed answer delivered as deltas", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return one JSON object.");
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, textDeltaRecord("msg-1", "part-1", '{"te'));
    upstream.send(0, textDeltaRecord("msg-1", "part-1", 'xt":"ok"}'));
    upstream.send(0, idleRecord());

    expect((await run).finalText).toBe('{"text":"ok"}');
  } finally {
    await close();
  }
});

test("does not duplicate a completed part that echoes its streamed delta", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return one JSON object.");
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, textDeltaRecord("msg-1", "part-1", '{"text":"ok"}'));
    upstream.send(0, completedTextRecord("msg-1", "part-1", '{"text":"ok"}'));
    upstream.send(0, idleRecord());

    expect((await run).finalText).toBe('{"text":"ok"}');
  } finally {
    await close();
  }
});

test("keeps every part of a later assistant message when the first also had parts", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return one JSON object.");
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, completedTextRecord("msg-1", "part-1", '{"text":'));
    upstream.send(0, completedTextRecord("msg-1", "part-2", '"first"}'));
    upstream.send(0, assistantMessageRecord("msg-2"));
    upstream.send(0, completedTextRecord("msg-2", "part-3", '{"text":'));
    upstream.send(0, completedTextRecord("msg-2", "part-4", '"second"}'));
    upstream.send(0, idleRecord());

    // The second message's own two parts survive; the first message is replaced.
    expect((await run).finalText).toBe('{"text":"second"}');
  } finally {
    await close();
  }
});

test("reports the latest assistant message rather than joining separate messages", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return one JSON object.");
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, completedTextRecord("msg-1", "part-1", "first answer"));
    upstream.send(0, assistantMessageRecord("msg-2"));
    // Distinct part id: OpenCode part ids are unique, and the translator keys
    // its emitted-text cursor by part id.
    upstream.send(0, completedTextRecord("msg-2", "part-2", "second answer"));
    upstream.send(0, idleRecord());

    // A new assistant message replaces the previous one instead of appending.
    expect((await run).finalText).toBe("second answer");
  } finally {
    await close();
  }
});

test("reassembles fragmented ordinary text even though a schema was requested", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return structured output.", {
      outputSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
    });
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    // Requesting a schema does not mean OpenCode returned one: this answer
    // arrives as ordinary fragmented text with no `structured` payload.
    upstream.send(0, completedTextRecord("msg-1", "part-1", '{"text":'));
    upstream.send(0, completedTextRecord("msg-1", "part-2", '"streamed"}'));
    upstream.send(0, idleRecord());

    expect((await run).finalText).toBe('{"text":"streamed"}');
  } finally {
    await close();
  }
});

test("does not let later prose overwrite a structured answer", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return structured output.", {
      outputSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
    });
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, completedTextRecord("msg-1", "part-1", "thinking out loud"));
    upstream.send(0, structuredRecord("msg-1", { text: "structured" }));
    // A later text part for the already-answered message must not win.
    upstream.send(0, completedTextRecord("msg-1", "part-2", " trailing prose"));
    upstream.send(0, idleRecord());

    expect((await run).finalText).toBe('{"text":"structured"}');
  } finally {
    await close();
  }
});

test("keeps a schema-mode structured emission as the whole answer", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return structured output.", {
      outputSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
    });
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, completedTextRecord("msg-1", "part-1", "thinking out loud"));
    upstream.send(0, structuredRecord("msg-1", { text: "structured" }));
    upstream.send(0, idleRecord());

    // The structured emission replaces the message; it is not appended to text.
    expect((await run).finalText).toBe('{"text":"structured"}');
  } finally {
    await close();
  }
});

test("prefers a structured emission that arrived while the turn start was still pending", async () => {
  const gate = deferred();
  const { session, upstream, close } = await startSession({ holdDispatch: gate.promise });
  try {
    const run = session.run("Return structured output.", {
      outputSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
    });
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    // startTurn has not resolved, so these events are buffered and replayed to
    // the reducer only after the translator has already marked msg-1 structured.
    const observed: string[] = [];
    session.subscribe((event) => {
      if (event.type === "timeline" && event.item.type === "assistant_message")
        observed.push(event.item.text);
    });
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, completedTextRecord("msg-1", "part-1", "thinking out loud"));
    upstream.send(0, structuredRecord("msg-1", { text: "structured" }));
    // Wait until the translator has actually processed them, so releasing the
    // gate cannot race ahead of the buffered events.
    await eventually(() => expect(observed).toHaveLength(2));
    gate.release();
    upstream.send(0, idleRecord());

    // The buffered text must not be mistaken for the structured emission.
    expect((await run).finalText).toBe('{"text":"structured"}');
  } finally {
    gate.release();
    await close();
  }
});

test("ignores reasoning parts when assembling the answer", async () => {
  const { session, upstream, close } = await startSession();
  try {
    const run = session.run("Return one JSON object.");
    await upstream.connected(1);
    upstream.send(0, connectedRecord());
    await upstream.dispatched();
    upstream.send(0, assistantMessageRecord("msg-1"));
    upstream.send(0, completedReasoningRecord("msg-1", "part-r", "private reasoning"));
    upstream.send(0, completedTextRecord("msg-1", "part-1", '{"text":"ok"}'));
    upstream.send(0, idleRecord());

    expect((await run).finalText).toBe('{"text":"ok"}');
  } finally {
    await close();
  }
});

async function startSession(config: { holdDispatch?: Promise<void> } = {}) {
  const upstream = await createUpstream(config.holdDispatch);
  let serverProcess: FakeServerProcess | null = null;
  const manager = new OpenCodeServerManager({
    logger: createTestLogger(),
    portAllocator: async () => upstream.port,
    resolveCommandPrefix: async () => ({ command: "opencode", args: [] }),
    resolveHomeDir: () => process.cwd(),
    spawnServerProcess: () => {
      serverProcess = new FakeServerProcess();
      return serverProcess as unknown as ChildProcess;
    },
    terminateProcess: async () => {
      serverProcess?.exit();
      return "terminated";
    },
    createEventSource: (options) =>
      new OpenCodeEventConsumer({ ...options, timing: new ManualTiming() }),
  });
  const client = new OpenCodeAgentClient(createTestLogger(), undefined, {
    serverManager: manager,
    createClient: ({ baseUrl, directory }) => createOpencodeClient({ baseUrl, directory }),
  });
  const session = await client.createSession({ provider: "opencode", cwd: "/workspace" });
  return {
    session,
    upstream,
    close: async () => {
      await session.close();
      await manager.shutdown();
      await upstream.close();
    },
  };
}

class ManualTiming implements OpenCodeEventConsumerTiming {
  private resolveWait: (() => void) | null = null;
  arm(): () => void {
    return () => undefined;
  }
  wait(_delayMs: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      this.resolveWait = resolve;
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  }
  async waiting(): Promise<void> {
    await eventually(() => expect(this.resolveWait).not.toBeNull());
  }
  advance(): void {
    this.resolveWait?.();
    this.resolveWait = null;
  }
}

class FakeServerProcess extends EventEmitter {
  readonly stdout = new EventEmitter();
  readonly stderr = new EventEmitter();
  readonly pid = 43_001;
  killed = false;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;

  constructor() {
    super();
    queueMicrotask(() => this.stdout.emit("data", Buffer.from("listening on test server\n")));
  }

  exit(): void {
    if (this.exitCode !== null) return;
    this.exitCode = 0;
    this.emit("exit", 0, null);
  }
}

async function createUpstream(holdDispatch?: Promise<void>) {
  const streams: ServerResponse[] = [];
  const dispatchIds: string[] = [];
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (request.url?.startsWith("/global/event")) {
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.flushHeaders();
      streams.push(response);
      return;
    }
    if (request.method === "POST" && pathname === "/session") {
      return json(response, { id: "session-1", directory: "/workspace" });
    }
    if (request.url?.includes("/prompt_async")) {
      void readBody(request).then(async (body) => {
        dispatchIds.push((JSON.parse(body) as { messageID: string }).messageID);
        // Holding the response keeps startTurn pending, so every event sent
        // before it is released is buffered by runProviderTurn and replayed to
        // the reducer after the translator has already classified them.
        if (holdDispatch) await holdDispatch;
        json(response, {});
        return undefined;
      });
      return;
    }
    if (request.url?.includes("/message")) return json(response, []);
    if (request.url?.includes("/status")) return json(response, {});
    return json(response, {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server address");
  return {
    port: address.port,
    connected: async (count: number) =>
      eventually(() => expect(streams.length).toBeGreaterThanOrEqual(count)),
    send(index: number, value: unknown) {
      streams[index]?.write(`data: ${JSON.stringify(value)}\n\n`);
    },
    dispatched: async (count = 1) => {
      await eventually(() => expect(dispatchIds.length).toBeGreaterThanOrEqual(count));
      return [...dispatchIds];
    },
    close: async () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function assistantMessageRecord(messageId: string) {
  return {
    directory: "/workspace",
    payload: {
      type: "message.updated",
      properties: {
        info: {
          id: messageId,
          sessionID: "session-1",
          role: "assistant",
          time: { created: 1 },
        },
      },
    },
  };
}

function structuredRecord(messageId: string, structured: unknown) {
  return {
    directory: "/workspace",
    payload: {
      type: "message.updated",
      properties: {
        info: {
          id: messageId,
          sessionID: "session-1",
          role: "assistant",
          structured,
          time: { created: 1, completed: 2 },
        },
      },
    },
  };
}

function textDeltaRecord(messageId: string, partId: string, delta: string) {
  return {
    directory: "/workspace",
    payload: {
      type: "message.part.delta",
      properties: {
        sessionID: "session-1",
        messageID: messageId,
        partID: partId,
        field: "text",
        delta,
      },
    },
  };
}

function completedTextRecord(messageId: string, partId: string, text: string) {
  return {
    directory: "/workspace",
    payload: {
      type: "message.part.updated",
      properties: {
        part: {
          id: partId,
          sessionID: "session-1",
          messageID: messageId,
          type: "text",
          text,
          time: { start: 1, end: 2 },
        },
      },
    },
  };
}

function completedReasoningRecord(messageId: string, partId: string, text: string) {
  return {
    directory: "/workspace",
    payload: {
      type: "message.part.updated",
      properties: {
        part: {
          id: partId,
          sessionID: "session-1",
          messageID: messageId,
          type: "reasoning",
          text,
          time: { start: 1, end: 2 },
        },
      },
    },
  };
}

function connectedRecord() {
  return { directory: "/workspace", payload: { type: "server.connected", properties: {} } };
}

function idleRecord() {
  return {
    directory: "/workspace",
    payload: {
      type: "session.status",
      properties: { sessionID: "session-1", status: { type: "idle" } },
    },
  };
}

function json(response: ServerResponse, body: unknown): void {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function readBody(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body;
}

async function eventually(assertion: () => void): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    try {
      assertion();
      return;
    } catch {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }
  assertion();
}
