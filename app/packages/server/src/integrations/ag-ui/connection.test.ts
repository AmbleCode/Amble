import { afterEach, describe, expect, it } from "vitest";
import type { ProviderEvent, ProviderInput } from "@getpaseo/plugin/server/provider";
import { createAgUiConnection, trimHistory } from "./connection.js";
import { createGuardedFetch } from "./guarded-fetch.js";
import {
  collect,
  sse,
  startFakeAgUi,
  startSseHeaders,
  type FakeAgUi,
  type FakeHandler,
} from "./test-support.js";

const TOKEN = "sk-live-SECRET-0123456789";
const fakes: FakeAgUi[] = [];
afterEach(async () => {
  await Promise.all(fakes.splice(0).map((fake) => fake.close()));
});

async function setup(
  handler: FakeHandler,
  extra: {
    limits?: Parameters<typeof createAgUiConnection>[0]["limits"];
    maxResponseBytes?: number;
  } = {},
) {
  const fake = await startFakeAgUi(handler);
  fakes.push(fake);
  const connection = createAgUiConnection({
    providerId: "ag-ui-demo",
    label: "Demo",
    url: fake.url,
    fetch: createGuardedFetch({
      url: fake.url,
      credentialHeader: () => ({ name: "Authorization", value: `Bearer ${TOKEN}` }),
      ...(extra.maxResponseBytes ? { limits: { maxResponseBytes: extra.maxResponseBytes } } : {}),
    }),
    ...(extra.limits ? { limits: extra.limits } : {}),
  });
  const seen = collect(connection);
  const open = async () => {
    await connection.send({
      type: "session.open",
      requestId: "r1",
      sessionId: "s1",
      history: "skip",
      config: {
        cwd: "/tmp",
        env: {},
        mcpServers: {},
        settings: {},
        persist: true,
        systemPrompt: "Be brief.",
      },
    } as ProviderInput);
  };
  const prompt = (text: string, id = "m1") =>
    connection.send({
      type: "session.prompt",
      sessionId: "s1",
      prompt: {
        clientMessageId: id,
        delivery: "auto",
        input: { type: "message", content: [{ type: "text", text }] },
      },
    });
  return { fake, connection, seen, open, prompt };
}

const turnState = (events: ProviderEvent[]) =>
  events.filter((e) => e.type === "session.turn").map((e) => (e as { state: string }).state);
const finished = (state: string) => (e: ProviderEvent) =>
  e.type === "session.turn" && e.state === state;

describe("AG-UI connection against a fake stream", () => {
  it("streams text, sends the whole thread and the key only as a header", async () => {
    const { fake, connection, seen, open, prompt } = await setup((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      res.write(sse({ type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" }));
      res.write(sse({ type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "Hello " }));
      res.write(sse({ type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "there\u0007" }));
      res.write(sse({ type: "TEXT_MESSAGE_END", messageId: "a1" }));
      res.end(sse({ type: "RUN_FINISHED", threadId: "s1", runId: "r" }));
    });
    await open();
    await prompt("hi");
    await seen.waitFor(finished("completed"));
    const text = seen.events.find(
      (e) => e.type === "timeline.item" && e.item.type === "assistant_message",
    ) as Extract<ProviderEvent, { type: "timeline.item" }>;
    expect(text.item).toMatchObject({ type: "assistant_message", text: "Hello there" });
    expect(turnState(seen.events)).toEqual(["started", "completed"]);

    const request = fake.requests[0]!;
    expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.stringify(request.body)).not.toContain(TOKEN);
    expect((request.body.messages as Array<{ role: string }>).map((m) => m.role)).toEqual([
      "system",
      "user",
    ]);
    expect(request.body.tools).toEqual([]);
    expect(JSON.stringify(seen.events)).not.toContain(TOKEN);

    await prompt("again", "m2");
    await seen.waitFor((e) => turnState([e]).includes("started") && fake.requests.length === 2);
    await seen.waitFor(() => turnState(seen.events).length === 4);
    const second = fake.requests[1]!.body.messages as Array<{ role: string; content?: string }>;
    expect(second.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(second[2]?.content).toBe("Hello there");
    await connection.close();
  });

  it("shows tool calls the agent ran itself, labelled as remote, never as an Amble tool", async () => {
    const { seen, open, prompt } = await setup((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      res.write(sse({ type: "TOOL_CALL_START", toolCallId: "t1", toolCallName: "lookup" }));
      res.write(sse({ type: "TOOL_CALL_ARGS", toolCallId: "t1", delta: '{"q":' }));
      res.write(sse({ type: "TOOL_CALL_ARGS", toolCallId: "t1", delta: '"cats"}' }));
      res.write(sse({ type: "TOOL_CALL_END", toolCallId: "t1" }));
      res.write(
        sse({ type: "TOOL_CALL_RESULT", messageId: "x", toolCallId: "t1", content: "3 hits" }),
      );
      res.end(sse({ type: "RUN_FINISHED", threadId: "s1", runId: "r" }));
    });
    await open();
    await prompt("find cats");
    await seen.waitFor(finished("completed"));
    const calls = seen.events.filter(
      (e) => e.type === "timeline.item" && e.item.type === "tool_call",
    ) as Array<Extract<ProviderEvent, { type: "timeline.item" }>>;
    const last = calls.at(-1)!.item as {
      status: string;
      metadata?: Record<string, unknown>;
      detail: unknown;
    };
    expect(last.status).toBe("completed");
    expect(last.metadata).toEqual({ ranOn: "remote-agent" });
    expect(last.detail).toEqual({ type: "unknown", input: { q: "cats" }, output: "3 hits" });
    expect(seen.events.some((e) => e.type === "session.permission")).toBe(false);
  });

  it("fails the turn on RUN_ERROR with a bounded, cleaned message", async () => {
    const { seen, open, prompt } = await setup((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      res.end(sse({ type: "RUN_ERROR", message: `boom\u0000${"x".repeat(2000)}` }));
    });
    await open();
    await prompt("hi");
    const failed = (await seen.waitFor(finished("failed"))) as Extract<
      ProviderEvent,
      { type: "session.turn" }
    >;
    expect(failed.error?.code).toBe("AGUI_RUN_ERROR");
    const error = seen.events.find(
      (e) => e.type === "timeline.item" && e.item.type === "error",
    ) as Extract<ProviderEvent, { type: "timeline.item" }>;
    expect((error.item as { message: string }).message.length).toBeLessThan(600);
    expect((error.item as { message: string }).message).not.toContain("\u0000");
  });

  it("aborts the connection when the turn is interrupted and drops timers", async () => {
    const { fake, seen, open, prompt, connection } = await setup((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      res.write(sse({ type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" }));
      // never finishes
    });
    await open();
    await prompt("hi");
    await seen.waitFor(() => fake.requests.length === 1);
    await connection.send({ type: "session.interrupt", requestId: "i1", sessionId: "s1" });
    await seen.waitFor(finished("canceled"));
    expect(
      await Promise.race([fake.aborted, new Promise((r) => setTimeout(() => r(false), 3000))]),
    ).toBe(true);
    // No late completion or failure after cancel.
    await new Promise((r) => setTimeout(r, 100));
    expect(turnState(seen.events)).toEqual(["started", "canceled"]);
    await connection.close();
  });

  it("aborts the stream when the session closes mid-run", async () => {
    const { fake, seen, open, prompt, connection } = await setup((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
    });
    await open();
    await prompt("hi");
    await seen.waitFor(() => fake.requests.length === 1);
    await connection.close();
    expect(
      await Promise.race([fake.aborted, new Promise((r) => setTimeout(() => r(false), 3000))]),
    ).toBe(true);
  });

  it("times out an idle stream", async () => {
    const { seen, open, prompt, connection } = await setup(
      (_req, res) => {
        startSseHeaders(res);
        res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      },
      { limits: { idleTimeoutMs: 150 } },
    );
    await open();
    await prompt("hi");
    const failed = (await seen.waitFor(finished("failed"))) as Extract<
      ProviderEvent,
      { type: "session.turn" }
    >;
    expect(failed.error?.code).toBe("AGUI_TIMEOUT");
    await connection.close();
  });

  it("refuses redirects, 401, non-stream replies and oversized responses with their codes", async () => {
    const cases: Array<[string, FakeHandler, string, number?]> = [
      [
        "redirect",
        (_req, res) => {
          res.writeHead(302, { location: "http://127.0.0.1:1/elsewhere" });
          res.end();
        },
        "AGUI_REDIRECT_REFUSED",
      ],
      [
        "401",
        (_req, res) => {
          res.writeHead(401);
          res.end("nope");
        },
        "AGUI_UNAUTHORIZED",
      ],
      [
        "html",
        (_req, res) => {
          res.writeHead(200, { "content-type": "text/html" });
          res.end("<html></html>");
        },
        "AGUI_PROTOCOL_ERROR",
      ],
      [
        "large",
        (_req, res) => {
          startSseHeaders(res);
          res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
          res.write(sse({ type: "CUSTOM", name: "x", value: "y".repeat(5000) }));
          res.end();
        },
        "AGUI_RESPONSE_TOO_LARGE",
        2000,
      ],
    ];
    for (const [name, handler, expected, maxResponseBytes] of cases) {
      const { seen, open, prompt, connection } = await setup(handler, { maxResponseBytes });
      await open();
      await prompt("hi");
      const failed = (await seen.waitFor(finished("failed"))) as Extract<
        ProviderEvent,
        { type: "session.turn" }
      >;
      expect(failed.error?.code, name).toBe(expected);
      expect(JSON.stringify(seen.events), name).not.toContain(TOKEN);
      await connection.close();
    }
  });

  it("does not report completion when the stream ends without RUN_FINISHED", async () => {
    const { seen, open, prompt } = await setup((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      res.end();
    });
    await open();
    await prompt("hi");
    const failed = (await seen.waitFor(finished("failed"))) as Extract<
      ProviderEvent,
      { type: "session.turn" }
    >;
    expect(failed.error?.code).toBe("AGUI_PROTOCOL_ERROR");
  });

  it("answers an interrupt through the existing permission flow, then resumes the run", async () => {
    const { fake, connection, seen, open, prompt } = await setup((req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      if (!req.body.resume) {
        res.end(
          sse({
            type: "RUN_FINISHED",
            threadId: "s1",
            runId: "r",
            outcome: {
              type: "interrupt",
              interrupts: [
                {
                  id: "int-1",
                  reason: "tool_approval",
                  message: "Send the email?",
                  toolCallId: "t9",
                },
              ],
            },
          }),
        );
        return;
      }
      res.write(sse({ type: "TEXT_MESSAGE_START", messageId: "a2", role: "assistant" }));
      res.write(sse({ type: "TEXT_MESSAGE_CONTENT", messageId: "a2", delta: "Sent." }));
      res.write(sse({ type: "TEXT_MESSAGE_END", messageId: "a2" }));
      res.end(sse({ type: "RUN_FINISHED", threadId: "s1", runId: "r2" }));
    });
    await open();
    await prompt("email bob");
    const asked = (await seen.waitFor((e) => e.type === "session.permission")) as Extract<
      ProviderEvent,
      { type: "session.permission" }
    >;
    expect(asked.request.kind).toBe("tool");
    expect(asked.request.id).toBe("int-1");
    expect(asked.request.description).toMatch(/grants nothing inside Amble/);
    // The turn is still open while it waits.
    expect(turnState(seen.events)).toEqual(["started"]);

    await sendPermission(connection, { behavior: "allow" });
    await seen.waitFor(finished("completed"));
    expect(fake.requests[1]!.body.resume).toEqual([
      { interruptId: "int-1", status: "resolved", payload: { approved: true } },
    ]);
  });

  it("sends a denial as an answer and a stop as a cancelled entry", async () => {
    for (const [response, expected] of [
      [
        { behavior: "deny", message: "no" },
        { interruptId: "int-1", status: "resolved", payload: { approved: false, message: "no" } },
      ],
      [
        { behavior: "deny", interrupt: true },
        { interruptId: "int-1", status: "cancelled" },
      ],
    ] as const) {
      const { fake, connection, seen, open, prompt } = await setup((req, res) => {
        startSseHeaders(res);
        res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
        res.end(
          req.body.resume
            ? sse({ type: "RUN_FINISHED", threadId: "s1", runId: "r2" })
            : sse({
                type: "RUN_FINISHED",
                threadId: "s1",
                runId: "r",
                outcome: { type: "interrupt", interrupts: [{ id: "int-1", reason: "q" }] },
              }),
        );
      });
      await open();
      await prompt("x");
      await seen.waitFor((e) => e.type === "session.permission");
      await sendPermission(connection, response);
      await seen.waitFor(finished("completed"));
      expect(fake.requests[1]!.body.resume).toEqual([expected]);
    }
  });

  it("fails the turn rather than guess when an interrupt has no id", async () => {
    const { seen, open, prompt } = await setup((_req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      res.end(
        sse({
          type: "RUN_FINISHED",
          threadId: "s1",
          runId: "r",
          outcome: { type: "interrupt", interrupts: [{ reason: "q" }] },
        }),
      );
    });
    await open();
    await prompt("x");
    const failed = (await seen.waitFor(finished("failed"))) as Extract<
      ProviderEvent,
      { type: "session.turn" }
    >;
    expect(["AGUI_INTERRUPT_UNSUPPORTED", "AGUI_PROTOCOL_ERROR"]).toContain(failed.error?.code);
  });

  it("gives an unanswered tool call a synthetic result so history never dangles", async () => {
    const { fake, seen, open, prompt } = await setup((req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      if (req.body.messages && (req.body.messages as unknown[]).length <= 2) {
        res.write(sse({ type: "TOOL_CALL_START", toolCallId: "t1", toolCallName: "slow" }));
        res.write(sse({ type: "TOOL_CALL_END", toolCallId: "t1" }));
      }
      res.end(sse({ type: "RUN_FINISHED", threadId: "s1", runId: "r" }));
    });
    await open();
    await prompt("one");
    await seen.waitFor(finished("completed"));
    await prompt("two", "m2");
    await seen.waitFor(() => fake.requests.length === 2);
    const messages = fake.requests[1]!.body.messages as Array<{
      role: string;
      toolCallId?: string;
      content?: string;
    }>;
    const tool = messages.find((m) => m.role === "tool");
    expect(tool?.toolCallId).toBe("t1");
    expect(tool?.content).toMatch(/not run/);
  });

  it("trims history by whole exchanges, newest kept", () => {
    const messages = Array.from({ length: 20 }, (_, i) =>
      i % 2 === 0
        ? ({ id: `u${i}`, role: "user", content: "q".repeat(100) } as const)
        : ({ id: `a${i}`, role: "assistant", content: "a".repeat(100) } as const),
    );
    const trimmed = trimHistory([...messages], 1000);
    expect(trimmed[0]?.role).toBe("user");
    expect(JSON.stringify(trimmed).length).toBeLessThanOrEqual(1100);
    expect(trimmed.at(-1)).toEqual(messages.at(-1));
  });
});

function sendPermission(
  connection: ReturnType<typeof createAgUiConnection>,
  response: Record<string, unknown>,
) {
  return connection.send({
    type: "session.permission",
    sessionId: "s1",
    permissionId: "int-1",
    response,
  } as ProviderInput);
}

describe("AG-UI connection events satisfy the host's provider schema", () => {
  it("every event emitted across text, tool, interrupt and error runs parses", async () => {
    const { ProviderEventSchema, ProviderInputSchema } =
      await import("@getpaseo/plugin/server/provider");
    const { seen, open, prompt, connection } = await setup((req, res) => {
      startSseHeaders(res);
      res.write(sse({ type: "RUN_STARTED", threadId: "s1", runId: "r" }));
      res.write(sse({ type: "REASONING_MESSAGE_START", messageId: "z", role: "reasoning" }));
      res.write(sse({ type: "REASONING_MESSAGE_CONTENT", messageId: "z", delta: "hmm" }));
      res.write(sse({ type: "REASONING_MESSAGE_END", messageId: "z" }));
      res.write(sse({ type: "TOOL_CALL_START", toolCallId: "t1", toolCallName: "x" }));
      res.write(sse({ type: "TOOL_CALL_END", toolCallId: "t1" }));
      res.end(
        req.body.resume
          ? sse({ type: "RUN_ERROR", message: "late failure" })
          : sse({
              type: "RUN_FINISHED",
              threadId: "s1",
              runId: "r",
              outcome: {
                type: "interrupt",
                interrupts: [{ id: "int-1", reason: "q", message: "ok?" }],
              },
            }),
      );
    });
    await open();
    await prompt("go");
    await seen.waitFor((e) => e.type === "session.permission");
    await sendPermission(connection, { behavior: "allow" });
    await seen.waitFor(finished("failed"));
    await connection.send({ type: "session.can_stop_runtime", requestId: "c", sessionId: "s1" });
    await connection.send({ type: "catalog", requestId: "k" });
    await connection.send({ type: "session.close", requestId: "x", sessionId: "s1" });
    for (const event of seen.events) expect(() => ProviderEventSchema.parse(event)).not.toThrow();
    expect(() =>
      ProviderInputSchema.parse({
        type: "session.permission",
        sessionId: "s1",
        permissionId: "int-1",
        response: { behavior: "allow" },
      }),
    ).not.toThrow();
  });
});
