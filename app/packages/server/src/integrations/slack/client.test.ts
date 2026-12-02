import { describe, expect, test, vi } from "vitest";
import { fetchSlackThreadContext, formatSlackThreadContext } from "./client.js";
import type { SlackMessageLink } from "./links.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }
  return input instanceof URL ? input.toString() : input.url;
}

function recordingFetch(handler: (url: string) => Response) {
  const requests: string[] = [];
  const authorizations: Array<string | null> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = requestUrl(input);
    requests.push(url);
    authorizations.push(new Headers(init?.headers).get("authorization"));
    return handler(url);
  };
  return { fetchImpl, requests, authorizations };
}

const link: SlackMessageLink = {
  channelId: "C0123456789",
  messageTs: "1700000000.123456",
  threadTs: null,
};

describe("fetchSlackThreadContext", () => {
  test("uses a fixed origin, rejects redirects and sets a deadline", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
      expect(new URL(requestUrl(input)).origin).toBe("https://slack.com");
      expect(init?.redirect).toBe("error");
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return jsonResponse({ ok: true, messages: [{ ts: link.messageTs, text: "Read me" }] });
    });
    await fetchSlackThreadContext({ token: "xoxb-test", link, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  test.each(["not JSON", "x".repeat(1_048_577)])(
    "rejects invalid and oversized responses",
    async (body) => {
      await expect(
        fetchSlackThreadContext({
          token: "xoxb-test",
          link,
          fetchImpl: async () => new Response(body),
        }),
      ).rejects.toMatchObject({ name: "SlackContextError", code: "invalid_response" });
    },
  );
  test("does not echo an unknown Slack error containing credentials", async () => {
    await expect(
      fetchSlackThreadContext({
        token: "xoxb-test",
        link,
        fetchImpl: async () => jsonResponse({ ok: false, error: "xoxb-test /private/credential" }),
      }),
    ).rejects.toMatchObject({
      code: "invalid_response",
      message: "Slack returned an unexpected error.",
    });
  });
  test.each([
    [401, "unauthorized"],
    [403, "unreachable"],
    [404, "unreachable"],
    [429, "rate_limited"],
    [500, "unreachable"],
    [302, "unreachable"],
  ])("retains HTTP %s diagnostics", async (status, code) => {
    await expect(
      fetchSlackThreadContext({
        token: "xoxb-test",
        link,
        fetchImpl: async () => new Response("private error", { status: Number(status) }),
      }),
    ).rejects.toMatchObject({ name: "SlackContextError", code, status });
  });
  test("cancels a stalled body without waiting for underlying cleanup", async () => {
    const controller = new AbortController();
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    const body = new ReadableStream<Uint8Array>({ cancel });
    const pending = fetchSlackThreadContext({
      token: "xoxb-test",
      link,
      signal: controller.signal,
      fetchImpl: async () => new Response(body),
    });
    await vi.waitFor(() => expect(body.locked).toBe(true));
    const reason = new Error("Caller cancelled");
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
    expect(cancel).toHaveBeenCalledOnce();
  }, 1000);
  test("resolves a message to its thread root and reads the replies", async () => {
    const { fetchImpl, requests, authorizations } = recordingFetch((url) => {
      if (url.includes("conversations.history")) {
        return jsonResponse({
          ok: true,
          messages: [{ ts: "1700000000.123456", thread_ts: "1699999999.000001" }],
        });
      }
      return jsonResponse({
        ok: true,
        has_more: false,
        messages: [
          { ts: "1699999999.000001", user: "U00000001", text: "Root message" },
          { ts: "1700000000.123456", user: "U00000002", text: "Reply message" },
        ],
      });
    });

    const context = await fetchSlackThreadContext({ token: "xoxb-test", link, fetchImpl });

    expect(requests[0]).toContain("conversations.history");
    expect(requests[0]).toContain("latest=1700000000.123456");
    expect(requests[1]).toContain("conversations.replies");
    expect(requests[1]).toContain("ts=1699999999.000001");
    expect(authorizations).toEqual(["Bearer xoxb-test", "Bearer xoxb-test"]);
    expect(context).toEqual({
      channelId: "C0123456789",
      threadTs: "1699999999.000001",
      truncated: false,
      messages: [
        { ts: "1699999999.000001", authorId: "U00000001", isBot: false, text: "Root message" },
        { ts: "1700000000.123456", authorId: "U00000002", isBot: false, text: "Reply message" },
      ],
    });
  });

  test("reads the thread directly when the link carries thread_ts", async () => {
    const { fetchImpl, requests } = recordingFetch(() =>
      jsonResponse({
        ok: true,
        messages: [{ ts: "1699999999.000001", user: "U00000001", text: "Root message" }],
      }),
    );

    await fetchSlackThreadContext({
      token: "xoxp-test",
      link: { ...link, threadTs: "1699999999.000001" },
      fetchImpl,
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain("conversations.replies");
    expect(requests[0]).toContain("ts=1699999999.000001");
  });

  test("reports truncation when Slack has more messages", async () => {
    const { fetchImpl } = recordingFetch(() =>
      jsonResponse({
        ok: true,
        has_more: true,
        messages: [{ ts: "1699999999.000001", user: "U00000001", text: "Root message" }],
      }),
    );

    const context = await fetchSlackThreadContext({
      token: "xoxb-test",
      link: { ...link, threadTs: "1699999999.000001" },
      fetchImpl,
    });

    expect(context.truncated).toBe(true);
  });

  test("maps Slack auth failures", async () => {
    const { fetchImpl } = recordingFetch(() => jsonResponse({ ok: false, error: "invalid_auth" }));

    await expect(
      fetchSlackThreadContext({ token: "xoxb-test", link, fetchImpl }),
    ).rejects.toMatchObject({ name: "SlackContextError", code: "unauthorized" });
  });

  test("does not substitute the previous message for a deleted linked message", async () => {
    const { fetchImpl, requests } = recordingFetch(() =>
      jsonResponse({
        ok: true,
        messages: [{ ts: "1699999999.000001", text: "Different conversation" }],
      }),
    );
    await expect(
      fetchSlackThreadContext({ token: "xoxb-test", link, fetchImpl }),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(requests).toHaveLength(1);
  });

  test.each(["missing_scope", "not_allowed_token_type"])(
    "classifies %s as a credential problem",
    async (error) => {
      await expect(
        fetchSlackThreadContext({
          token: "xoxb-test",
          link,
          fetchImpl: async () => jsonResponse({ ok: false, error }),
        }),
      ).rejects.toMatchObject({ code: "unauthorized" });
    },
  );

  test.each([
    { response_metadata: { next_cursor: "next" }, text: "Root message" },
    { response_metadata: { next_cursor: "" }, text: "x".repeat(4001) },
  ])(
    "reports cursor pagination and clipped message content",
    async ({ response_metadata, text }) => {
      const context = await fetchSlackThreadContext({
        token: "xoxb-test",
        link: { ...link, threadTs: link.messageTs },
        fetchImpl: async () =>
          jsonResponse({ ok: true, response_metadata, messages: [{ ts: link.messageTs, text }] }),
      });
      expect(context.truncated).toBe(true);
    },
  );

  test("maps channel membership failures", async () => {
    const { fetchImpl } = recordingFetch(() =>
      jsonResponse({ ok: false, error: "not_in_channel" }),
    );

    await expect(
      fetchSlackThreadContext({ token: "xoxb-test", link, fetchImpl }),
    ).rejects.toMatchObject({ code: "not_in_channel" });
  });

  test("maps rate limits", async () => {
    const { fetchImpl } = recordingFetch(() => jsonResponse({ ok: false }, 429));

    await expect(
      fetchSlackThreadContext({ token: "xoxb-test", link, fetchImpl }),
    ).rejects.toMatchObject({ code: "rate_limited", status: 429 });
  });

  test("fails when Slack returns no messages", async () => {
    const { fetchImpl } = recordingFetch(() => jsonResponse({ ok: true, messages: [] }));

    await expect(
      fetchSlackThreadContext({ token: "xoxb-test", link, fetchImpl }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("formatSlackThreadContext", () => {
  test("renders authors, timestamps and cleaned text", () => {
    const markdown = formatSlackThreadContext({
      channelId: "C0123456789",
      threadTs: "1699999999.000001",
      truncated: false,
      messages: [
        {
          ts: "1699999999.000001",
          authorId: "U00000001",
          isBot: false,
          text: "Hello <@U00000002> &amp; welcome",
        },
      ],
    });

    expect(markdown).toContain("Slack thread in channel C0123456789 (1 message)");
    expect(markdown).toContain("**@U00000001** (2023-11-14T22:13:19.000Z):");
    expect(markdown).toContain("Hello @U00000002 & welcome");
  });

  test("notes truncation", () => {
    const markdown = formatSlackThreadContext({
      channelId: "C0123456789",
      threadTs: "1699999999.000001",
      truncated: true,
      messages: [{ ts: "1699999999.000001", authorId: null, isBot: true, text: "beep" }],
    });

    expect(markdown).toContain("**bot**");
    expect(markdown).toContain("truncated to fit the context limit");
  });
});
