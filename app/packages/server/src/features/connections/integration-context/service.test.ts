import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { createIntegrationContextService } from "./service.js";
import {
  removeIntegrationConnection,
  removeIntegrationCredential,
  saveIntegrationConnection,
  writeIntegrationCredential,
} from "./connections.js";

function createHome(): string {
  return mkdtempSync(path.join(tmpdir(), "amble-integration-context-"));
}

function writeCredential(home: string, provider: string, body: unknown): string {
  const directory = path.join(home, "integrations");
  mkdirSync(directory, { recursive: true });
  const filePath = path.join(directory, `${provider}.json`);
  writeFileSync(filePath, JSON.stringify(body));
  return filePath;
}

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

const SLACK_LINK = "https://acme.slack.com/archives/C0123456789/p1700000000123456";
const readerFixtures = [
  {
    provider: "slack",
    url: SLACK_LINK,
    field: "token",
    token: "xoxb-test",
    origin: "https://slack.com",
    authorization: "Bearer xoxb-test",
  },
  {
    provider: "microsoft-teams",
    url: "https://teams.microsoft.com/l/message/19%3Aabc%40thread.tacv2/1700000000000?groupId=team-1",
    field: "accessToken",
    token: "fake-secret",
    origin: "https://graph.microsoft.com",
    authorization: "Bearer fake-secret",
  },
  {
    provider: "discord",
    url: "https://discord.com/channels/1/2/3",
    field: "token",
    token: "fake-secret",
    origin: "https://discord.com",
    authorization: "Bot fake-secret",
  },
  {
    provider: "linear",
    url: "https://linear.app/acme/issue/ENG-1",
    field: "apiKey",
    token: "fake-secret",
    origin: "https://api.linear.app",
    authorization: "fake-secret",
  },
  {
    provider: "github",
    url: "https://github.com/acme/repo/issues/1",
    field: "token",
    token: "fake-secret",
    origin: "https://api.github.com",
    authorization: "Bearer fake-secret",
  },
  {
    provider: "notion",
    url: "https://notion.so/a1b2c3d4e5f67890abcdef1234567890",
    field: "token",
    token: "fake-secret",
    origin: "https://api.notion.com",
    authorization: "Bearer fake-secret",
  },
] as const;

describe("createIntegrationContextService", () => {
  test.each(["slack", "microsoft-teams", "discord", "linear", "github", "notion"] as const)(
    "%s rejects unsafe hand-written credentials before making a request",
    async (provider) => {
      const home = createHome();
      const urls = {
        slack: SLACK_LINK,
        "microsoft-teams":
          "https://teams.microsoft.com/l/message/19%3Aabc%40thread.tacv2/1700000000000?groupId=team-1",
        discord: "https://discord.com/channels/1/2/3",
        linear: "https://linear.app/acme/issue/ENG-1",
        github: "https://github.com/acme/repo/issues/1",
        notion: "https://notion.so/a1b2c3d4e5f67890abcdef1234567890",
      };
      const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({}, 401));
      const service = createIntegrationContextService({ paseoHome: home, fetchImpl });
      try {
        for (const token of [
          "fake\u0000secret",
          "fake\u007fsecret",
          "fake\nsecret",
          "fake secret",
          "x".repeat(4097),
          "fake\u0100secret",
        ]) {
          writeCredential(home, provider, {
            [readerFixtures.find((fixture) => fixture.provider === provider)!.field]: token,
          });
          const result = await service.resolve(urls[provider]);
          expect(result).toMatchObject({
            status: "unavailable",
            code: "invalid_credentials",
            provider,
          });
          expect(JSON.stringify(result)).not.toContain("fake");
        }
        expect(fetchImpl).not.toHaveBeenCalled();
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );
  test.each(
    readerFixtures.flatMap((fixture) =>
      (["remove", "replace"] as const).map((change) => Object.assign({}, fixture, { change })),
    ),
  )(
    "$provider $change cancels pending reads across service instances without returning stale content",
    async ({ provider, token, url, change }) => {
      const home = createHome();
      let signal: AbortSignal | null | undefined;
      const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
        signal = init?.signal;
        return new Promise<Response>(() => {});
      });
      try {
        saveIntegrationConnection({ paseoHome: home, provider, token });
        const first = createIntegrationContextService({ paseoHome: home, fetchImpl });
        const second = createIntegrationContextService({ paseoHome: home, fetchImpl });
        const pending = [first.resolve(url), second.resolve(url)];
        await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(2));
        if (change === "remove") removeIntegrationConnection({ paseoHome: home, provider });
        else
          saveIntegrationConnection({
            paseoHome: home,
            provider,
            token: provider === "slack" ? "xoxb-replaced" : "replacement-secret",
          });
        expect(signal?.aborted).toBe(true);
        for (const result of await Promise.all(pending)) {
          expect(result).toMatchObject({ status: "unavailable", code: "not_connected", provider });
          expect(JSON.stringify(result)).not.toContain("secret");
        }
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
    1000,
  );
  test.each(readerFixtures)(
    "$provider uses only its fixed API and normalized saved credential",
    async ({ provider, field, token, authorization, origin, url }) => {
      const home = createHome();
      const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
        expect(new URL(requestUrl(input)).origin).toBe(origin);
        expect(new Headers(init?.headers).get("authorization")).toBe(authorization);
        expect(init?.redirect).toBe("error");
        return jsonResponse({}, 401);
      });
      try {
        writeCredential(home, provider, { [field]: `  ${token}\n` });
        const result = await createIntegrationContextService({
          paseoHome: home,
          fetchImpl,
        }).resolve(url);
        expect(result).toMatchObject({ status: "unavailable", code: "unauthorized", provider });
        expect(fetchImpl).toHaveBeenCalledOnce();
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );
  test.each(readerFixtures)(
    "$provider detects manual removal before another request or result",
    async ({ provider, field, token, url }) => {
      const home = createHome();
      try {
        const file = writeCredential(home, provider, { [field]: token });
        const fetchImpl = vi.fn<typeof fetch>(async () => {
          rmSync(file);
          const pageId = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
          const timestamp = "2026-10-19T12:00:00Z";
          const subjects = {
            slack: { ok: true, messages: [{ ts: "1700000000.123456", text: "Do not deliver" }] },
            "microsoft-teams": { id: "1700000000000", body: { content: "Do not deliver" } },
            discord: { id: "2", guild_id: "1" },
            linear: {
              data: {
                issue: {
                  id: "issue",
                  identifier: "ENG-1",
                  title: "Do not deliver",
                  description: "Do not deliver",
                  url: "https://linear.app/acme/issue/ENG-1",
                  createdAt: timestamp,
                  creator: null,
                  comments: { nodes: [], pageInfo: { hasNextPage: false } },
                },
              },
            },
            github: {
              number: 1,
              title: "Do not deliver",
              body: "Do not deliver",
              html_url: "https://github.com/acme/repo/issues/1",
              user: null,
              created_at: timestamp,
            },
            notion: { object: "page", id: pageId, properties: {} },
          };
          return jsonResponse(subjects[provider]);
        });
        const result = await createIntegrationContextService({
          paseoHome: home,
          fetchImpl,
        }).resolve(url);
        expect(result).toMatchObject({ status: "unavailable", code: "not_connected", provider });
        expect(fetchImpl).toHaveBeenCalledOnce();
        expect(JSON.stringify(result)).not.toContain("Do not deliver");
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );
  test("concurrent reads keep a current connection usable and replacement admits a fresh read", async () => {
    const home = createHome();
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fake-secret");
      return jsonResponse({}, 401);
    });
    try {
      saveIntegrationConnection({ paseoHome: home, provider: "github", token: "fake-secret" });
      const service = createIntegrationContextService({ paseoHome: home, fetchImpl });
      const results = await Promise.all([
        service.resolve("https://github.com/acme/repo/issues/1"),
        service.resolve("https://github.com/acme/repo/issues/1"),
      ]);
      for (const result of results) expect(result).toMatchObject({ code: "unauthorized" });
      saveIntegrationConnection({ paseoHome: home, provider: "github", token: "fake-secret" });
      await expect(service.resolve("https://github.com/acme/repo/issues/1")).resolves.toMatchObject(
        { code: "unauthorized" },
      );
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  test("disconnect isolates other hosts/providers and cancelled work keeps the caller reason", async () => {
    const home = createHome();
    const otherHome = createHome();
    const controller = new AbortController();
    let signal: AbortSignal | null | undefined;
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      signal = init?.signal;
      return new Promise<Response>(() => {});
    });
    try {
      saveIntegrationConnection({ paseoHome: home, provider: "github", token: "fake-secret" });
      const service = createIntegrationContextService({ paseoHome: home, fetchImpl });
      const pending = service.resolve("https://github.com/acme/repo/issues/1", {
        signal: controller.signal,
      });
      await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce());
      removeIntegrationConnection({ paseoHome: otherHome, provider: "github" });
      removeIntegrationConnection({ paseoHome: home, provider: "notion" });
      expect(signal?.aborted).toBe(false);
      // Invalid replacement must preserve both the saved credential and pending reads.
      expect(() =>
        saveIntegrationConnection({ paseoHome: home, provider: "github", token: "bad token" }),
      ).toThrow();
      expect(signal?.aborted).toBe(false);
      const reason = new Error("Caller cancelled");
      controller.abort(reason);
      await expect(pending).rejects.toBe(reason);
      expect(signal?.aborted).toBe(true);
      const stopped = vi.fn<typeof fetch>();
      await expect(
        createIntegrationContextService({ paseoHome: home, fetchImpl: stopped }).resolve(
          "https://github.com/acme/repo/issues/1",
          { signal: controller.signal },
        ),
      ).rejects.toBe(reason);
      expect(stopped).not.toHaveBeenCalled();
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(otherHome, { recursive: true, force: true });
    }
  }, 1000);
  test.each(["github", "notion"] as const)(
    "resolves %s through saved host credentials",
    async (provider) => {
      const home = createHome();
      const pageId = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
      try {
        writeCredential(home, provider, { token: "fake-secret" });
        const fetchImpl: typeof fetch = async (input) => {
          const url = requestUrl(input);
          if (url.includes("/issues/"))
            return jsonResponse(
              url.includes("comments?")
                ? []
                : {
                    number: 1,
                    title: "Discussion",
                    body: "Read this discussion",
                    html_url: "https://github.com/acme/repo/issues/1",
                    user: null,
                    created_at: "2026-10-02T12:00:00Z",
                  },
            );
          return jsonResponse(
            url.endsWith("/markdown")
              ? {
                  object: "page_markdown",
                  id: pageId,
                  markdown: "Read this discussion",
                  truncated: false,
                  unknown_block_ids: [],
                }
              : { object: "page", id: pageId, properties: {} },
          );
        };
        const url =
          provider === "github"
            ? "https://github.com/acme/repo/issues/1"
            : `https://notion.so/${pageId}`;
        const result = await createIntegrationContextService({
          paseoHome: home,
          fetchImpl,
        }).resolve(url);
        expect(result).toMatchObject({
          status: "resolved",
          document: { provider, messageCount: 1, truncated: false },
        });
        expect(JSON.stringify(result)).toContain("Read this discussion");
        expect(JSON.stringify(result)).not.toContain("fake-secret");
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );
  test.each(["discord", "linear"] as const)(
    "returns %s context through the existing service",
    async (provider) => {
      const home = createHome();
      try {
        writeCredential(
          home,
          provider,
          provider === "discord" ? { token: "fake-secret" } : { apiKey: "fake-secret" },
        );
        const message = {
          id: "3",
          channel_id: "2",
          content: "Read this discussion",
          timestamp: "2026-10-02T12:00:00Z",
          author: { id: "4", username: "Ada" },
        };
        const fetchImpl: typeof fetch = async (input) => {
          const url = requestUrl(input);
          if (url.endsWith("/channels/2")) return jsonResponse({ id: "2", guild_id: "1" });
          if (url.endsWith("/messages/3")) return jsonResponse(message);
          if (url.includes("around=")) return jsonResponse([message]);
          return jsonResponse({
            data: {
              issue: {
                id: "issue",
                identifier: "ENG-1",
                title: "Discussion",
                description: "Read this discussion",
                url: "https://linear.app/acme/issue/ENG-1",
                createdAt: "2026-10-02T12:00:00Z",
                creator: null,
                comments: { nodes: [], pageInfo: { hasNextPage: false } },
              },
            },
          });
        };
        const url =
          provider === "discord"
            ? "https://discord.com/channels/1/2/3"
            : "https://linear.app/acme/issue/ENG-1";
        const result = await createIntegrationContextService({
          paseoHome: home,
          fetchImpl,
        }).resolve(url);
        expect(result).toMatchObject({
          status: "resolved",
          document: { provider, messageCount: 1, truncated: false },
        });
        expect(JSON.stringify(result)).toContain("Read this discussion");
        expect(JSON.stringify(result)).not.toContain("fake-secret");
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );
  test.each([
    ["discord", "https://discord.com/channels/1/2/3", { token: "fake-secret" }],
    ["linear", "https://linear.app/acme/issue/ENG-1/test", { apiKey: "fake-secret" }],
    ["github", "https://github.com/acme/repo/issues/1", { token: "fake-secret" }],
    [
      "notion",
      "https://www.notion.so/Brief-a1b2c3d4e5f67890abcdef1234567890",
      { token: "fake-secret" },
    ],
  ] as const)(
    "loads %s credentials per call, diagnoses errors, and stops after disconnect",
    async (provider, url, credential) => {
      const home = createHome();
      const fetchImpl = vi.fn<typeof fetch>(async () =>
        jsonResponse({ error: "fake-secret" }, 401),
      );
      const service = createIntegrationContextService({ paseoHome: home, fetchImpl });
      try {
        await expect(service.resolve(url)).resolves.toMatchObject({
          provider,
          code: "not_connected",
        });
        expect(fetchImpl).not.toHaveBeenCalled();
        const file = writeCredential(home, provider, { wrong: true });
        await expect(service.resolve(url)).resolves.toMatchObject({
          provider,
          code: "invalid_credentials",
        });
        expect(fetchImpl).not.toHaveBeenCalled();
        writeCredential(home, provider, credential);
        const result = await service.resolve(url);
        expect(result).toMatchObject({ provider, code: "unauthorized" });
        expect(JSON.stringify(result)).not.toContain("fake-secret");
        expect(fetchImpl).toHaveBeenCalledOnce();
        rmSync(file);
        await expect(service.resolve(url)).resolves.toMatchObject({
          provider,
          code: "not_connected",
        });
        expect(fetchImpl).toHaveBeenCalledOnce();
        await expect(service.resolve("https://evil.test/issue/ENG-1")).resolves.toMatchObject({
          code: "unsupported_link",
        });
        expect(fetchImpl).toHaveBeenCalledOnce();
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );
  test("resolves a Slack permalink with a saved token", async () => {
    const home = createHome();
    writeCredential(home, "slack", { token: "xoxb-test" });
    const authorizations: Array<string | null> = [];
    const fetchImpl: typeof fetch = async (_input, init) => {
      authorizations.push(new Headers(init?.headers).get("authorization"));
      return jsonResponse({
        ok: true,
        messages: [{ ts: "1700000000.123456", user: "U00000001", text: "Ship it" }],
      });
    };
    const service = createIntegrationContextService({ paseoHome: home, fetchImpl });

    const result = await service.resolve(SLACK_LINK);

    expect(authorizations).toEqual(["Bearer xoxb-test", "Bearer xoxb-test"]);
    expect(result.status).toBe("resolved");
    if (result.status !== "resolved") {
      return;
    }
    expect(result.document.provider).toBe("slack");
    expect(result.document.title).toBe("Slack thread in channel C0123456789");
    expect(result.document.messageCount).toBe(1);
    expect(result.document.truncated).toBe(false);
    expect(result.document.markdown).toContain("Ship it");
  });

  test("reports a missing Slack connection with the credential path", async () => {
    const home = createHome();
    const service = createIntegrationContextService({ paseoHome: home });

    const result = await service.resolve(SLACK_LINK);

    expect(result).toMatchObject({
      status: "unavailable",
      code: "not_connected",
      provider: "slack",
    });
    if (result.status !== "unavailable") {
      return;
    }
    expect(result.message).toContain(path.join(home, "integrations", "slack.json"));
  });

  test("reports an invalid Slack credential file", async () => {
    const home = createHome();
    writeCredential(home, "slack", { nope: true });
    const service = createIntegrationContextService({ paseoHome: home });

    await expect(service.resolve(SLACK_LINK)).resolves.toMatchObject({
      status: "unavailable",
      code: "invalid_credentials",
      provider: "slack",
    });
  });

  test("refuses links it does not recognize", async () => {
    const service = createIntegrationContextService({ paseoHome: createHome() });

    await expect(
      service.resolve("https://example.com/archives/C0123456789/p1700000000123456"),
    ).resolves.toMatchObject({ status: "unavailable", code: "unsupported_link" });
    await expect(service.resolve("   ")).resolves.toMatchObject({
      status: "unavailable",
      code: "unsupported_link",
    });
  });

  test("maps Teams permission failures", async () => {
    const home = createHome();
    writeCredential(home, "microsoft-teams", { accessToken: "graph-token" });
    const fetchImpl: typeof fetch = async () => jsonResponse({ error: "forbidden" }, 403);
    const service = createIntegrationContextService({ paseoHome: home, fetchImpl });

    const result = await service.resolve(
      "https://teams.microsoft.com/l/message/19%3Aabc%40thread.tacv2/1700000000000?groupId=team-1",
    );

    expect(result).toMatchObject({
      status: "unavailable",
      code: "forbidden",
      provider: "microsoft-teams",
    });
  });

  test("resolves a Teams channel thread with a saved token", async () => {
    const home = createHome();
    writeCredential(home, "microsoft-teams", { accessToken: "graph-token" });
    const fetchImpl: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.includes("/replies")) {
        return jsonResponse({ value: [] });
      }
      return jsonResponse({
        id: "1700000000000",
        createdDateTime: "2026-09-20T10:00:00Z",
        body: { contentType: "html", content: "<p>Hello team</p>" },
        from: { user: { displayName: "Ada Lovelace" } },
      });
    };
    const service = createIntegrationContextService({ paseoHome: home, fetchImpl });

    const result = await service.resolve(
      "https://teams.microsoft.com/l/message/19%3Aabc%40thread.tacv2/1700000000000?groupId=team-1",
    );

    expect(result.status).toBe("resolved");
    if (result.status !== "resolved") {
      return;
    }
    expect(result.document.provider).toBe("microsoft-teams");
    expect(result.document.title).toBe("Microsoft Teams channel thread");
    expect(result.document.markdown).toContain("**Ada Lovelace**");
    expect(result.document.markdown).toContain("Hello team");
  });

  test("resolves a Teams chat through the documented collection and names its excerpt", async () => {
    const home = createHome();
    writeCredential(home, "microsoft-teams", { accessToken: "graph-token" });
    const requests: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = requestUrl(input);
      requests.push(url);
      if (new URL(url).pathname.endsWith("/messages")) return jsonResponse({ value: [] });
      return jsonResponse({
        id: "1700000000000",
        createdDateTime: "2026-09-20T10:00:00Z",
        body: { contentType: "text", content: "Keep <widget> literal" },
      });
    };
    const result = await createIntegrationContextService({ paseoHome: home, fetchImpl }).resolve(
      "https://teams.microsoft.com/l/message/19%3Achat%40thread.v2/1700000000000",
    );
    expect(result).toMatchObject({
      status: "resolved",
      document: { title: "Microsoft Teams chat excerpt", messageCount: 1, truncated: false },
    });
    if (result.status === "resolved")
      expect(result.document.markdown).toContain("Keep <widget> literal");
    expect(requests).toHaveLength(2);
    expect(requests.some((url) => url.includes("/replies"))).toBe(false);
  });
});

const TRELLO_KEY = "0123456789abcdef0123456789abcdef";
const TRELLO_TOKEN = "abcdef1234567890abcdef1234567890";
const expandedReaders = [
  {
    provider: "gitlab",
    url: "https://gitlab.com/acme/web/-/issues/12",
    credential: "fake-secret",
    origin: "https://gitlab.com",
    authorization: "Bearer fake-secret",
  },
  {
    provider: "jira",
    url: "https://acme.atlassian.net/browse/PROJ-12",
    credential: "ada@example.com:fake-secret",
    origin: "https://acme.atlassian.net",
    authorization: `Basic ${Buffer.from("ada@example.com:fake-secret").toString("base64")}`,
  },
  {
    provider: "asana",
    url: "https://app.asana.com/0/1111111111111111/2222222222222222",
    credential: "fake-secret",
    origin: "https://app.asana.com",
    authorization: "Bearer fake-secret",
  },
  {
    provider: "trello",
    url: "https://trello.com/c/a1b2c3d4",
    credential: `${TRELLO_KEY}:${TRELLO_TOKEN}`,
    origin: "https://api.trello.com",
    authorization: `OAuth oauth_consumer_key="${TRELLO_KEY}", oauth_token="${TRELLO_TOKEN}"`,
  },
  {
    provider: "airtable",
    url: "https://airtable.com/appABCDEFGHIJKLMNOP/tblABCDEFGHIJKLMNOP/recABCDEFGHIJKLMNOP",
    credential: "fake-secret",
    origin: "https://api.airtable.com",
    authorization: "Bearer fake-secret",
  },
  {
    provider: "sentry",
    url: "https://acme.sentry.io/issues/123456/",
    credential: "fake-secret",
    origin: "https://sentry.io",
    authorization: "Bearer fake-secret",
  },
  {
    provider: "figma",
    url: "https://www.figma.com/file/abcdefghij123456/Checkout",
    credential: "fake-secret",
    origin: "https://api.figma.com",
    authorization: "Bearer fake-secret",
  },
] as const;

describe("expanded linked-context readers", () => {
  test.each(expandedReaders)(
    "$provider reports missing, invalid and rejected credentials without a stray request",
    async ({ provider, url, credential, origin, authorization }) => {
      const home = createHome();
      const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
        expect(new URL(requestUrl(input)).origin).toBe(origin);
        expect(new Headers(init?.headers).get("authorization")).toBe(authorization);
        expect(init?.redirect).toBe("error");
        return jsonResponse({}, 401);
      });
      const service = createIntegrationContextService({ paseoHome: home, fetchImpl });
      try {
        await expect(service.resolve(url)).resolves.toMatchObject({
          status: "unavailable",
          code: "not_connected",
          provider,
        });
        expect(fetchImpl).not.toHaveBeenCalled();
        writeCredential(home, provider, { wrong: true });
        await expect(service.resolve(url)).resolves.toMatchObject({
          status: "unavailable",
          code: "invalid_credentials",
          provider,
        });
        expect(fetchImpl).not.toHaveBeenCalled();
        writeIntegrationCredential({ paseoHome: home, provider, token: credential });
        const result = await service.resolve(url);
        expect(result).toMatchObject({ status: "unavailable", code: "unauthorized", provider });
        expect(JSON.stringify(result)).not.toContain("fake-secret");
        expect(fetchImpl).toHaveBeenCalledOnce();
        removeIntegrationConnection({ paseoHome: home, provider: "github" });
        writeCredential(home, provider, { wrong: true });
        await expect(service.resolve(url)).resolves.toMatchObject({ code: "invalid_credentials" });
        expect(fetchImpl).toHaveBeenCalledOnce();
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );

  test("resolves a GitLab issue through the shared service", async () => {
    const home = createHome();
    const page = [
      {
        iid: 12,
        title: "Pipeline fails",
        description: "Read this discussion",
        web_url: "https://gitlab.com/acme/web/-/issues/12",
        created_at: "2026-10-01T10:00:00.000Z",
        author: { name: "Ada" },
      },
      [],
    ];
    const fetchImpl: typeof fetch = async () => jsonResponse(page.shift() ?? []);
    try {
      writeIntegrationCredential({ paseoHome: home, provider: "gitlab", token: "fake-secret" });
      const result = await createIntegrationContextService({
        paseoHome: home,
        fetchImpl,
      }).resolve("https://gitlab.com/acme/web/-/issues/12");
      expect(result).toMatchObject({
        status: "resolved",
        document: { provider: "gitlab", messageCount: 1, truncated: false },
      });
      expect(JSON.stringify(result)).toContain("Read this discussion");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test.each(expandedReaders)(
    "$provider stops a pending read when its credential is removed",
    async ({ provider, url, credential }) => {
      const home = createHome();
      let signal: AbortSignal | null | undefined;
      const fetchImpl = vi.fn<typeof fetch>(async (_input, init) => {
        signal = init?.signal;
        return new Promise<Response>(() => {});
      });
      try {
        writeIntegrationCredential({ paseoHome: home, provider, token: credential });
        const pending = createIntegrationContextService({ paseoHome: home, fetchImpl }).resolve(
          url,
        );
        await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce());
        removeIntegrationCredential({ paseoHome: home, provider });
        expect(signal?.aborted).toBe(true);
        await expect(pending).resolves.toMatchObject({
          status: "unavailable",
          code: "not_connected",
          provider,
        });
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
    1000,
  );
});
