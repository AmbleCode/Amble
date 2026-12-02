import { describe, expect, test, vi } from "vitest";
import { fetchTeamsThreadContext, formatTeamsThreadContext, teamsHtmlToText } from "./client.js";
import type { TeamsMessageLink } from "./links.js";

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

function teamsMessage(overrides: Record<string, unknown> = {}) {
  return {
    id: "1700000000000",
    createdDateTime: "2026-09-20T10:00:00Z",
    body: { contentType: "html", content: "<p>Hello <strong>team</strong></p>" },
    from: { user: { displayName: "Ada Lovelace" } },
    ...overrides,
  };
}

const channelLink: TeamsMessageLink = {
  threadId: "19:abc@thread.tacv2",
  messageId: "1700000000000",
  teamId: "team-1",
  parentMessageId: null,
};

describe("fetchTeamsThreadContext", () => {
  test("uses a fixed origin, rejects redirects and sets a deadline", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
      expect(new URL(requestUrl(input)).origin).toBe("https://graph.microsoft.com");
      expect(init?.redirect).toBe("error");
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return jsonResponse(requestUrl(input).includes("/replies") ? { value: [] } : teamsMessage());
    });
    await fetchTeamsThreadContext({ accessToken: "graph-token", link: channelLink, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  test.each(["not JSON", "x".repeat(1_048_577)])(
    "rejects invalid and oversized responses",
    async (body) => {
      await expect(
        fetchTeamsThreadContext({
          accessToken: "graph-token",
          link: channelLink,
          fetchImpl: async () => new Response(body),
        }),
      ).rejects.toMatchObject({ name: "TeamsContextError", code: "invalid_response" });
    },
  );
  test.each([
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [429, "rate_limited"],
    [500, "unreachable"],
    [302, "unreachable"],
  ])("retains HTTP %s diagnostics", async (status, code) => {
    await expect(
      fetchTeamsThreadContext({
        accessToken: "graph-token",
        link: channelLink,
        fetchImpl: async () => new Response("private error", { status: Number(status) }),
      }),
    ).rejects.toMatchObject({ name: "TeamsContextError", code, status });
  });
  test("cancels a stalled body without waiting for underlying cleanup", async () => {
    const controller = new AbortController();
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    const body = new ReadableStream<Uint8Array>({ cancel });
    const pending = fetchTeamsThreadContext({
      accessToken: "graph-token",
      link: channelLink,
      signal: controller.signal,
      fetchImpl: async () => new Response(body),
    });
    await vi.waitFor(() => expect(body.locked).toBe(true));
    const reason = new Error("Caller cancelled");
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
    expect(cancel).toHaveBeenCalledOnce();
  }, 1000);
  test("reads a channel message and its replies", async () => {
    const { fetchImpl, requests, authorizations } = recordingFetch((url) => {
      if (url.includes("/replies")) {
        return jsonResponse({
          value: [teamsMessage({ id: "1700000000001", replyToId: "1700000000000" })],
        });
      }
      return jsonResponse(teamsMessage());
    });

    const context = await fetchTeamsThreadContext({
      accessToken: "graph-token",
      link: channelLink,
      fetchImpl,
    });

    expect(requests[0]).toBe(
      "https://graph.microsoft.com/v1.0/teams/team-1/channels/19%3Aabc%40thread.tacv2/messages/1700000000000",
    );
    expect(new URL(requests[1]!).pathname).toBe(
      "/v1.0/teams/team-1/channels/19%3Aabc%40thread.tacv2/messages/1700000000000/replies",
    );
    expect(new URL(requests[1]!).searchParams.get("$top")).toBe("50");
    expect(authorizations).toEqual(["Bearer graph-token", "Bearer graph-token"]);
    expect(context.conversationKind).toBe("channel");
    expect(context.rootMessageId).toBe("1700000000000");
    expect(context.messages).toHaveLength(2);
    expect(context.messages[0]).toMatchObject({
      authorName: "Ada Lovelace",
      text: "Hello team",
    });
  });

  test("reads the linked chat message and documented preceding-message collection", async () => {
    const { fetchImpl, requests } = recordingFetch((url) => {
      const target = new URL(url);
      // Graph has no /chats/{id}/messages/{id}/replies endpoint.
      if (target.pathname.endsWith("/messages")) {
        expect(target.searchParams.get("$orderby")).toBe("createdDateTime desc");
        expect(target.searchParams.get("$filter")).toBe("createdDateTime lt 2026-09-20T10:00:00Z");
        return jsonResponse({ value: [teamsMessage({ createdDateTime: "2026-09-20T09:59:00Z" })] });
      }
      expect(target.pathname.endsWith("/1700000000001")).toBe(true);
      return jsonResponse(teamsMessage({ id: "1700000000001" }));
    });

    const context = await fetchTeamsThreadContext({
      accessToken: "graph-token",
      link: {
        threadId: "19:chat@thread.v2",
        messageId: "1700000000001",
        teamId: null,
        parentMessageId: "1700000000000",
      },
      fetchImpl,
    });

    expect(context.conversationKind).toBe("chat");
    expect(requests[0]).toBe(
      "https://graph.microsoft.com/v1.0/chats/19%3Achat%40thread.v2/messages/1700000000001",
    );
    expect(new URL(requests[1]!).pathname).toBe("/v1.0/chats/19%3Achat%40thread.v2/messages");
    expect(requests).toHaveLength(2);
    expect(context.messages.map((message) => message.id)).toEqual([
      "1700000000000",
      "1700000000001",
    ]);
    expect(formatTeamsThreadContext(context)).toContain("excerpt, not a complete thread");
  });

  test("reports channel pagination even when the first page is short, without following its URL", async () => {
    const { fetchImpl, requests } = recordingFetch((url) =>
      jsonResponse(
        url.includes("/replies")
          ? {
              value: [],
              "@odata.nextLink": "https://untrusted.example/secret",
            }
          : teamsMessage(),
      ),
    );
    const context = await fetchTeamsThreadContext({
      accessToken: "token",
      link: channelLink,
      fetchImpl,
    });
    expect(context.truncated).toBe(true);
    expect(requests).toHaveLength(2);
  });

  test.each([{}, { value: null }, { value: [null] }])(
    "rejects malformed reply collections instead of claiming no replies: %j",
    async (payload) => {
      const { fetchImpl } = recordingFetch((url) =>
        jsonResponse(url.includes("/replies") ? payload : teamsMessage()),
      );
      await expect(
        fetchTeamsThreadContext({ accessToken: "token", link: channelLink, fetchImpl }),
      ).rejects.toMatchObject({ code: "invalid_response" });
    },
  );

  test("refuses a different message returned for the pasted link", async () => {
    await expect(
      fetchTeamsThreadContext({
        accessToken: "token",
        link: channelLink,
        fetchImpl: async () => jsonResponse(teamsMessage({ id: "other" })),
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  test("preserves literal angle brackets in text bodies and reports per-message clipping", async () => {
    const { fetchImpl } = recordingFetch((url) =>
      jsonResponse(
        url.includes("/replies")
          ? { value: [] }
          : teamsMessage({
              body: {
                contentType: "text",
                content: "Use <widget> &amp; literal " + "x".repeat(4000),
              },
            }),
      ),
    );
    const context = await fetchTeamsThreadContext({
      accessToken: "token",
      link: channelLink,
      fetchImpl,
    });
    expect(context.messages[0]?.text).toContain("Use <widget> &amp; literal");
    expect(context.truncated).toBe(true);
  });

  test("resolves the thread root from a reply link", async () => {
    const { fetchImpl, requests } = recordingFetch((url) => {
      if (url.includes("/replies")) {
        return jsonResponse({ value: [] });
      }
      if (url.endsWith("/1700000000001")) {
        return jsonResponse(teamsMessage({ id: "1700000000001", replyToId: "1700000000000" }));
      }
      return jsonResponse(teamsMessage());
    });

    const context = await fetchTeamsThreadContext({
      accessToken: "graph-token",
      link: { ...channelLink, messageId: "1700000000001" },
      fetchImpl,
    });

    expect(requests[0]?.endsWith("/1700000000001")).toBe(true);
    expect(requests[1]?.endsWith("/1700000000000")).toBe(true);
    expect(context.rootMessageId).toBe("1700000000000");
  });

  test("refuses a channel link that does not identify the team", async () => {
    const { fetchImpl, requests } = recordingFetch(() => jsonResponse(teamsMessage()));

    await expect(
      fetchTeamsThreadContext({
        accessToken: "graph-token",
        link: { ...channelLink, teamId: null },
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: "unsupported_link" });
    expect(requests).toHaveLength(0);
  });

  test("maps Graph permission failures", async () => {
    const { fetchImpl } = recordingFetch(() => jsonResponse({ error: "forbidden" }, 403));

    await expect(
      fetchTeamsThreadContext({ accessToken: "graph-token", link: channelLink, fetchImpl }),
    ).rejects.toMatchObject({ code: "forbidden", status: 403 });
  });

  test("maps Graph auth failures", async () => {
    const { fetchImpl } = recordingFetch(() => jsonResponse({ error: "unauthorized" }, 401));

    await expect(
      fetchTeamsThreadContext({ accessToken: "graph-token", link: channelLink, fetchImpl }),
    ).rejects.toMatchObject({ code: "unauthorized" });
  });
});

describe("teamsHtmlToText", () => {
  test("converts Teams HTML bodies to plain text", () => {
    expect(teamsHtmlToText("<p>Hello<br>world</p><div>&amp; more</div>")).toBe(
      "Hello\nworld\n& more",
    );
  });
});

describe("formatTeamsThreadContext", () => {
  test("renders authors, timestamps and truncation", () => {
    const markdown = formatTeamsThreadContext({
      conversationKind: "channel",
      threadId: "19:abc@thread.tacv2",
      rootMessageId: "1700000000000",
      truncated: true,
      messages: [
        {
          id: "1700000000000",
          authorName: "Ada Lovelace",
          createdDateTime: "2026-09-20T10:00:00Z",
          text: "Hello team",
        },
      ],
    });

    expect(markdown).toContain("Microsoft Teams channel thread (1 message)");
    expect(markdown).toContain("**Ada Lovelace** (2026-09-20T10:00:00Z):");
    expect(markdown).toContain("Hello team");
    expect(markdown).toContain("truncated to fit the context limit");
  });
});
