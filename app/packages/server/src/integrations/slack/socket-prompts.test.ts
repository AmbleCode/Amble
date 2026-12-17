import { describe, expect, it, vi } from "vitest";
import type { ChannelPromptInbox } from "../../features/chat-agents/channel-prompts/index.js";
import { SlackSocketPrompts, type SlackSocketWebSocket } from "./socket-prompts.js";

function setup(inbox: Partial<ChannelPromptInbox> = {}) {
  const sent: string[] = [];
  const listeners: Record<string, (data?: { toString(): string }) => void> = {};
  const socket: SlackSocketWebSocket = {
    on: (event: string, listener: never) => void (listeners[event] = listener),
    send: (data) => void sent.push(data),
    close: vi.fn(),
  };
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const method = String(url).split("/").pop()!;
    calls.push({ method, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ ok: true, url: "wss://x", ts: "1.2" }));
  });
  const diagnostics: string[] = [];
  const prompts = {
    submitCode: vi.fn(async () => "accepted" as const),
    decide: vi.fn(() => "accepted" as const),
    liveCodeTokenFor: vi.fn(() => "tok"),
    isLive: vi.fn(() => true),
    ...inbox,
  } as unknown as ChannelPromptInbox;
  const slack = new SlackSocketPrompts({
    botToken: "xoxb-1",
    appToken: "xapp-1",
    ownerUserId: "UOWNER",
    allowedChannelIds: ["C1"],
    prompts,
    fetch: fetchMock as unknown as typeof fetch,
    connect: () => socket,
    onDiagnostic: (code) => diagnostics.push(code),
  });
  let counter = 0;
  const frame = async (payload: unknown, type = "interactive", envelope = `e${++counter}`) => {
    listeners.message!({
      toString: () => JSON.stringify({ type, envelope_id: envelope, payload }),
    });
    await new Promise((r) => setTimeout(r, 0));
  };
  return { slack, prompts, calls, sent, diagnostics, frame, socket };
}

/** A prompt inbox whose every prompt has ended (for example after a restart). */
function setupEnded() {
  return setup({ isLive: vi.fn(() => false) });
}

/** A submit that settles only when the test calls `finish`, like a slow page fill. */
function setupSlowSubmit() {
  let release!: () => void;
  const pending = new Promise<"accepted">((resolve) => {
    release = () => resolve("accepted");
  });
  return { t: setup({ submitCode: vi.fn(() => pending) }), finish: () => release() };
}

/** A submit that fails with an error naming the typed code. */
function setupFailingSubmit() {
  return setup({
    submitCode: vi.fn(async () => {
      throw new Error("boom 987654");
    }),
  });
}

function ephemeralCall(calls: Array<{ method: string; body: Record<string, unknown> }>) {
  return calls.find((c) => c.method === "chat.postEphemeral");
}

function silenceConsole(method: "log" | "error") {
  return vi.spyOn(console, method).mockImplementation(() => {});
}

describe("SlackSocketPrompts", () => {
  it("drops interactions from anyone but the owner before reading them", async () => {
    const t = setup();
    await t.slack.start();
    await t.frame({
      type: "view_submission",
      user: { id: "UOTHER" },
      view: { private_metadata: "tok" },
    });
    expect(t.prompts.submitCode).not.toHaveBeenCalled();
    expect(JSON.parse(t.sent[0]!)).toEqual({ envelope_id: "e1" });
    expect(t.diagnostics).toEqual(["CHANNEL_CODE_SENDER_NOT_ALLOWED"]);
    t.slack.stop();
  });

  it("opens the modal on the button and submits the code without echoing it", async () => {
    const t = setup();
    await t.slack.start();
    await t.frame({
      type: "block_actions",
      user: { id: "UOWNER" },
      channel: { id: "C1" },
      trigger_id: "trig",
      actions: [{ action_id: "amble_code", value: "tok" }],
    });
    expect(t.calls.find((c) => c.method === "views.open")?.body.trigger_id).toBe("trig");
    await t.frame({
      type: "view_submission",
      user: { id: "UOWNER" },
      view: {
        callback_id: "amble_code_modal",
        private_metadata: "tok",
        state: { values: { code_block: { code: { value: "123456" } } } },
      },
    });
    expect(t.prompts.submitCode).toHaveBeenCalledWith({
      token: "tok",
      platform: "slack",
      userId: "UOWNER",
      code: "123456",
    });
    expect(JSON.parse(t.sent.at(-1)!).payload).toEqual({ response_action: "clear" });
    expect(JSON.stringify(t.calls)).not.toContain("123456");
    expect(JSON.stringify(t.diagnostics)).not.toContain("123456");
    t.slack.stop();
  });

  it("refuses a button from a channel off the allowlist and a stale prompt", async () => {
    const t = setup({ isLive: vi.fn(() => false) });
    await t.slack.start();
    await t.frame({
      type: "block_actions",
      user: { id: "UOWNER" },
      channel: { id: "C9" },
      actions: [],
    });
    expect(t.calls.some((c) => c.method === "views.open")).toBe(false);
    await t.frame({
      type: "block_actions",
      user: { id: "UOWNER" },
      channel: { id: "C1" },
      actions: [{ action_id: "amble_code", value: "old" }],
    });
    expect(t.diagnostics).toContain("CHANNEL_CODE_REQUEST_ENDED");
    expect(t.calls.some((c) => c.method === "views.open")).toBe(false);
    t.slack.stop();
  });

  it("routes approval buttons to the broker", async () => {
    const t = setup();
    await t.slack.start();
    await t.frame({
      type: "block_actions",
      user: { id: "UOWNER" },
      channel: { id: "C1" },
      actions: [{ action_id: "amble_no", value: "tok" }],
    });
    expect(t.prompts.decide).toHaveBeenCalledWith({
      token: "tok",
      platform: "slack",
      userId: "UOWNER",
      approve: false,
    });
    t.slack.stop();
  });

  it("posts and withdraws prompt cards through the owner's bot token", async () => {
    const t = setup();
    const surface = t.slack.createSurface({ channelId: "C1" });
    await surface.sendCodePrompt!({ token: "tok", label: "Bank", expiresInMs: 1000 });
    await surface.withdraw!("tok", "answered");
    expect(t.calls.map((c) => c.method)).toEqual(["chat.postMessage", "chat.delete"]);
  });

  it("sends approval detail parts as plain messages before the card", async () => {
    const t = setup();
    const surface = t.slack.createSurface({ channelId: "C1", threadTs: "9.9" });
    await surface.sendText!("part one @here");
    await surface.sendText!("part two");
    await surface.sendApprovalPrompt!({
      token: "tok",
      title: "Run",
      detail: "part one",
      expiresInMs: 1000,
      scopes: ["once"],
    });
    const posts = t.calls.filter((call) => call.method === "chat.postMessage");
    expect(posts).toHaveLength(3);
    expect(posts[0]!.body).toMatchObject({ text: "part one @\u200bhere", thread_ts: "9.9" });
    expect(posts[2]!.body.blocks).toBeDefined();
  });

  it("posts the command as literal text, not Slack markup", async () => {
    const t = setup();
    const surface = t.slack.createSurface({ channelId: "C1" });
    await surface.sendText!("sort <in.txt | head >out.txt && echo ok");
    await surface.sendApprovalPrompt!({
      token: "tok",
      title: "Run",
      detail: "rm *.log *.tmp <http://a|b>",
      expiresInMs: 1000,
      scopes: ["once"],
    });
    const [part, card] = t.calls.filter((call) => call.method === "chat.postMessage");
    expect(part!.body).toMatchObject({
      text: "sort &lt;in.txt | head &gt;out.txt &amp;&amp; echo ok",
      mrkdwn: false,
    });
    expect(card!.body.blocks).toContainEqual({
      type: "section",
      text: { type: "plain_text", text: "rm *.log *.tmp <http://a|b>", emoji: false },
    });
  });

  it("retries one rate-limited call after Retry-After, capped, and no more", async () => {
    const t = setup();
    const waits: number[] = [];
    const answers = [429, 429];
    let calls = 0;
    (t.slack as unknown as { options: { sleep: (ms: number) => Promise<void> } }).options.sleep =
      async (ms) => {
        waits.push(ms);
      };
    (t.slack as unknown as { request: unknown }).request = async () => {
      calls += 1;
      return calls === 1
        ? new Response("{}", { status: 429, headers: { "retry-after": "99" } })
        : new Response(JSON.stringify({ ok: true, ts: "1.2" }), { status: 200 });
    };
    const surface = t.slack.createSurface({ channelId: "C1" });
    await surface.sendCodePrompt!({ token: "tok", label: "Bank", expiresInMs: 1000 });
    expect(waits).toEqual([10_000]);
    expect(calls).toBe(2);
    // Refused twice is a failure, not a loop.
    calls = 0;
    (t.slack as unknown as { request: unknown }).request = async () => {
      calls += 1;
      return new Response("{}", { status: answers[0] });
    };
    await expect(
      surface.sendCodePrompt!({ token: "t2", label: "Bank", expiresInMs: 1000 }),
    ).rejects.toThrow();
    expect(calls).toBe(2);
  });

  it("reports a fixed code when the socket cannot open", async () => {
    const t = setup();
    (t.slack as unknown as { request: unknown }).request = async () =>
      new Response("{}", { status: 500 });
    await expect(t.slack.start()).rejects.toThrow("CHANNEL_CODE_PLATFORM_FAILED");
    expect(t.diagnostics).toEqual(["CHANNEL_CODE_PLATFORM_FAILED"]);
    t.slack.stop();
  });

  describe("Slack adapter hardening", () => {
    it("acknowledges non-interactive envelopes without reading them", async () => {
      const t = setup();
      await t.slack.start();
      await t.frame({ event: { text: "secret chatter" } }, "events_api");
      expect(JSON.parse(t.sent[0]!)).toEqual({ envelope_id: "e1" });
      expect(t.prompts.submitCode).not.toHaveBeenCalled();
      t.slack.stop();
    });

    it("acknowledges a redelivered envelope but handles it once", async () => {
      const t = setup();
      await t.slack.start();
      const action = {
        type: "block_actions",
        user: { id: "UOWNER" },
        channel: { id: "C1" },
        actions: [{ action_id: "amble_ok", value: "tok" }],
      };
      await t.frame(action, "interactive", "dup");
      await t.frame(action, "interactive", "dup");
      expect(t.sent).toHaveLength(2);
      expect(t.prompts.decide).toHaveBeenCalledTimes(1);
      t.slack.stop();
    });

    it("refuses an interaction from another workspace after the owner check", async () => {
      const t = setup();
      const again = new SlackSocketPrompts({
        botToken: "xoxb-1",
        appToken: "xapp-1",
        ownerUserId: "UOWNER",
        teamId: "TOWN",
        allowedChannelIds: ["C1"],
        prompts: t.prompts,
        fetch: (async () =>
          new Response(JSON.stringify({ ok: true, url: "wss://x" }))) as typeof fetch,
        connect: () => t.socket,
        onDiagnostic: (c) => t.diagnostics.push(c),
      });
      await again.start();
      await t.frame({
        type: "block_actions",
        user: { id: "UOWNER", team_id: "TOTHER" },
        channel: { id: "C1" },
        actions: [{ action_id: "amble_ok", value: "tok" }],
      });
      expect(t.prompts.decide).not.toHaveBeenCalled();
      expect(t.diagnostics).toEqual(["CHANNEL_CODE_SENDER_NOT_ALLOWED"]);
      again.stop();
    });

    const submit = (code: string) => ({
      type: "view_submission",
      user: { id: "UOWNER" },
      view: {
        callback_id: "amble_code_modal",
        private_metadata: "tok",
        state: { values: { code_block: { code: { value: code } } } },
      },
    });

    it("keeps the form open with an inline error for a malformed code, then accepts a retry", async () => {
      const t = setup();
      await t.slack.start();
      await t.frame(submit("   "));
      expect(JSON.parse(t.sent.at(-1)!).payload).toMatchObject({ response_action: "errors" });
      expect(t.prompts.submitCode).not.toHaveBeenCalled();
      expect(t.diagnostics).toContain("CHANNEL_CODE_INPUT_REJECTED");
      await t.frame(submit("654321"));
      expect(t.prompts.submitCode).toHaveBeenCalledTimes(1);
    });

    it("answers a submit for an ended prompt (for example after a restart) inside the form", async () => {
      const t = setupEnded();
      await t.slack.start();
      await t.frame(submit("123456"));
      expect(JSON.parse(t.sent.at(-1)!).payload.response_action).toBe("errors");
      expect(t.prompts.submitCode).not.toHaveBeenCalled();
      expect(t.diagnostics).toEqual(["CHANNEL_CODE_REQUEST_ENDED"]);
    });

    it("acknowledges the submit before a slow page fill finishes (three second limit)", async () => {
      const { t, finish } = setupSlowSubmit();
      await t.slack.start();
      await t.frame(submit("123456"));
      expect(JSON.parse(t.sent.at(-1)!).payload).toEqual({ response_action: "clear" });
      finish();
    });

    it("threads the ephemeral notice under the card that was pressed", async () => {
      const t = setupEnded();
      await t.slack.start();
      await t.frame({
        type: "block_actions",
        user: { id: "UOWNER" },
        channel: { id: "C1" },
        message: { ts: "9.9", thread_ts: "5.5" },
        actions: [{ action_id: "amble_code", value: "old" }],
      });
      expect(ephemeralCall(t.calls)?.body.thread_ts).toBe("5.5");
    });

    it("never logs or posts the typed code, even when the platform fails", async () => {
      const spy = silenceConsole("log");
      const err = silenceConsole("error");
      const t = setupFailingSubmit();
      await t.slack.start();
      await t.frame(submit("987654"));
      expect(t.diagnostics).toEqual(["CHANNEL_CODE_FILL_FAILED"]);
      expect(
        JSON.stringify([t.calls, t.diagnostics, spy.mock.calls, err.mock.calls]),
      ).not.toContain("987654");
      spy.mockRestore();
      err.mockRestore();
    });
  });

  describe("connection lifetime", () => {
    function timed() {
      vi.useFakeTimers();
      const sockets: Array<{
        listeners: Record<string, (d?: { toString(): string }) => void>;
        close: ReturnType<typeof vi.fn>;
        ping: ReturnType<typeof vi.fn>;
        sent: string[];
      }> = [];
      const diagnostics: string[] = [];
      const slack = new SlackSocketPrompts({
        botToken: "xoxb-1",
        appToken: "xapp-1",
        ownerUserId: "UOWNER",
        allowedChannelIds: ["C1"],
        prompts: {} as ChannelPromptInbox,
        reconnectMs: 1000,
        heartbeatMs: 1000,
        helloTimeoutMs: 2500,
        random: () => 0.5,
        fetch: (async () =>
          new Response(JSON.stringify({ ok: true, url: "wss://x" }))) as typeof fetch,
        connect: () => {
          const entry = {
            listeners: {} as Record<string, (d?: { toString(): string }) => void>,
            close: vi.fn(),
            ping: vi.fn(),
            sent: [] as string[],
          };
          sockets.push(entry);
          return {
            on: (event: string, listener: never) => void (entry.listeners[event] = listener),
            send: (d: string) => void entry.sent.push(d),
            close: entry.close,
            ping: entry.ping,
          };
        },
        onDiagnostic: (c) => diagnostics.push(c),
      });
      return { slack, sockets, diagnostics };
    }
    const hello = (s: { listeners: Record<string, (d?: { toString(): string }) => void> }) =>
      s.listeners.message!({ toString: () => JSON.stringify({ type: "hello" }) });

    it("backs off exponentially after drops and resets once Slack says hello", async () => {
      const { slack, sockets } = timed();
      try {
        await slack.start();
        sockets[0]!.listeners.close!();
        await vi.advanceTimersByTimeAsync(999);
        expect(sockets).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(2);
        expect(sockets).toHaveLength(2);
        sockets[1]!.listeners.close!();
        await vi.advanceTimersByTimeAsync(1999);
        expect(sockets).toHaveLength(2);
        await vi.advanceTimersByTimeAsync(2);
        expect(sockets).toHaveLength(3);
        hello(sockets[2]!);
        sockets[2]!.listeners.close!();
        await vi.advanceTimersByTimeAsync(1001);
        expect(sockets).toHaveLength(4);
      } finally {
        slack.stop();
        vi.useRealTimers();
      }
    });

    it("replaces the link at once when Slack asks for a refresh", async () => {
      const { slack, sockets } = timed();
      try {
        await slack.start();
        hello(sockets[0]!);
        sockets[0]!.listeners.message!({ toString: () => JSON.stringify({ type: "disconnect" }) });
        await vi.advanceTimersByTimeAsync(300);
        expect(sockets).toHaveLength(2);
      } finally {
        slack.stop();
        vi.useRealTimers();
      }
    });

    it("replaces a pre-opened link that never says hello", async () => {
      const { slack, sockets, diagnostics } = timed();
      try {
        await slack.start();
        await vi.advanceTimersByTimeAsync(3000);
        expect(sockets[0]!.close).toHaveBeenCalled();
        expect(diagnostics).toContain("CHANNEL_CODE_PLATFORM_FAILED");
        await vi.advanceTimersByTimeAsync(2000);
        expect(sockets.length).toBeGreaterThan(1);
      } finally {
        slack.stop();
        vi.useRealTimers();
      }
    });

    it("pings a quiet link and replaces a half-open one that stops answering", async () => {
      const { slack, sockets } = timed();
      try {
        await slack.start();
        hello(sockets[0]!);
        await vi.advanceTimersByTimeAsync(1000);
        expect(sockets[0]!.ping).toHaveBeenCalled();
        sockets[0]!.listeners.pong!();
        await vi.advanceTimersByTimeAsync(2500);
        expect(sockets[0]!.close).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(2000);
        expect(sockets[0]!.close).toHaveBeenCalled();
      } finally {
        slack.stop();
        vi.useRealTimers();
      }
    });

    it("stays closed after stop", async () => {
      const { slack, sockets } = timed();
      try {
        await slack.start();
        slack.stop();
        sockets[0]!.listeners.close!();
        await vi.advanceTimersByTimeAsync(120_000);
        expect(sockets).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
