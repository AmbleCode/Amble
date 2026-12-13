// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import pino from "pino";
import { describe, expect, test } from "vitest";

import { createLiveCallProtocol } from "./protocols.js";
import { LiveCallSession } from "./session.js";
import type { LiveCallEvent, LiveCallTransport } from "./types.js";

class FakeTransport implements LiveCallTransport {
  readonly sent: string[] = [];
  closed = false;
  connectCount = 0;
  failConnect: Error | null = null;
  private messageHandler: ((data: string) => void) | null = null;
  private closeHandler: ((event: { code: number; reason: string }) => void) | null = null;
  private errorHandler: ((error: Error) => void) | null = null;

  async connect(): Promise<void> {
    this.connectCount += 1;
    if (this.failConnect) throw this.failConnect;
  }

  send(text: string): void {
    if (this.closed) throw new Error("send after close");
    this.sent.push(text);
  }

  close(): void {
    this.closed = true;
  }

  onMessage(handler: (data: string) => void): void {
    this.messageHandler = handler;
  }

  onClose(handler: (event: { code: number; reason: string }) => void): void {
    this.closeHandler = handler;
  }

  onError(handler: (error: Error) => void): void {
    this.errorHandler = handler;
  }

  receive(data: string): void {
    this.messageHandler?.(data);
  }

  serverClose(code: number, reason: string): void {
    this.closeHandler?.({ code, reason });
  }

  fail(error: Error): void {
    this.errorHandler?.(error);
  }
}

const logger = pino({ level: "silent" });

function createSession(provider: "gemini" | "qwen" | "grok" = "gemini") {
  const transport = new FakeTransport();
  const events: LiveCallEvent[] = [];
  const protocol = createLiveCallProtocol(provider, {
    provider,
    model: "",
    instructions: "You are a test call.",
    apiKey: "test-key",
  });
  const session = new LiveCallSession({
    protocol,
    transport,
    logger,
    onEvent: (event) => events.push(event),
  });
  return { session, transport, events };
}

describe("a live call session", () => {
  test("opens with the setup frame and reports the provider's ready", async () => {
    const { session, transport, events } = createSession();
    await session.start();
    expect(transport.connectCount).toBe(1);
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]).toContain('"setup"');

    transport.receive(JSON.stringify({ setupComplete: {} }));
    expect(session.isReady).toBe(true);
    expect(events).toEqual([{ type: "ready" }]);
  });

  test("carries the microphone, the model's speech and both transcripts", async () => {
    const { session, transport, events } = createSession();
    await session.start();
    const sentBefore = transport.sent.length;

    session.sendAudio(Buffer.from([1, 0]).toString("base64"));
    expect(transport.sent.length).toBe(sentBefore + 1);
    expect(JSON.parse(transport.sent[sentBefore])).toMatchObject({
      realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000" } },
    });

    const pcm = Buffer.from([2, 0]).toString("base64");
    transport.receive(
      JSON.stringify({
        serverContent: {
          modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm } }] },
          inputTranscription: { text: "what is this" },
          outputTranscription: { text: "a photo" },
        },
      }),
    );
    expect(events.some((event) => event.type === "audio")).toBe(true);
    expect(events).toContainEqual({ type: "user_transcript", text: "what is this" });
    expect(events).toContainEqual({ type: "bot_transcript", text: "a photo" });
  });

  test("a photo reaches a provider that takes one, and the call says when it does not", async () => {
    const gemini = createSession("gemini");
    await gemini.session.start();
    gemini.session.sendImage("QUJD", "image/jpeg");
    expect(gemini.transport.sent.some((frame) => frame.includes('"video"'))).toBe(true);
    expect(gemini.events).toHaveLength(0);

    const grok = createSession("grok");
    await grok.session.start();
    grok.session.sendImage("QUJD", "image/jpeg");
    expect(grok.transport.sent.some((frame) => frame.includes("input_image_buffer"))).toBe(false);
    expect(grok.events).toEqual([{ type: "image_ignored" }]);
  });

  test("nothing is sent after the call stops, and the provider's own close is reported", async () => {
    const { session, transport, events } = createSession();
    await session.start();
    session.stop();
    expect(transport.closed).toBe(true);
    session.sendAudio("AAAA");
    expect(transport.sent).toHaveLength(1);

    transport.serverClose(1011, "provider went away");
    expect(events).toEqual([]);
    expect(session.isOpen).toBe(false);
  });

  test("a provider close ends the call and is reported once", async () => {
    const { session, transport, events } = createSession();
    await session.start();
    transport.serverClose(1011, "provider went away");
    expect(events).toEqual([{ type: "closed", code: 1011, reason: "provider went away" }]);
    expect(session.isOpen).toBe(false);
  });

  test("a failed connection surfaces to the caller and leaves nothing open", async () => {
    const { session, transport } = createSession();
    transport.failConnect = new Error("no route to host");
    await expect(session.start()).rejects.toThrow("no route to host");
    expect(session.isOpen).toBe(false);
  });

  test("a socket error becomes a report the call can show", async () => {
    const { session, transport, events } = createSession();
    await session.start();
    transport.fail(new Error("certificate expired"));
    expect(events).toContainEqual({ type: "error", message: "certificate expired" });
  });
});
