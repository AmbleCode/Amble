import { expect, test, vi } from "vitest";
import { readIntegrationContext } from "./index.js";
import type { IntegrationContextService } from "./index.js";
import { IntegrationContextReadResultSchema } from "@getpaseo/protocol/integration-context";
import { formatSlackThreadContext } from "../../../integrations/slack/index.js";
import { formatTeamsThreadContext } from "../../../integrations/microsoft-teams/index.js";

test("renderer context projection sanitizes paths and provider errors and retains exact content", async () => {
  const signal = new AbortController().signal;
  const service: IntegrationContextService = {
    resolve: vi.fn(async () => ({
      status: "unavailable",
      code: "not_connected",
      message: "secret /private/token-file",
    })),
  };
  const denied = await readIntegrationContext(service, "https://example.com", signal);
  expect(JSON.stringify(denied)).not.toContain("secret");
  expect(denied).toMatchObject({ status: "unavailable", code: "not_connected" });
  const document = {
    provider: "github" as const,
    url: "https://github.com/acme/web/issues/1",
    title: "Issue",
    markdown: "Exact source text",
    messageCount: 1,
    truncated: true,
  };
  service.resolve = vi.fn(async () => ({ status: "resolved", document }));
  expect(await readIntegrationContext(service, document.url, signal)).toMatchObject({
    status: "resolved",
    document: { ...document, readAt: expect.any(String) },
  });
  expect(service.resolve).toHaveBeenCalledWith(document.url, { signal });
});

test.each([
  "unsupported_link",
  "not_connected",
  "invalid_credentials",
  "unauthorized",
  "forbidden",
  "not_in_channel",
  "not_found",
  "rate_limited",
  "unreachable",
  "invalid_response",
] as const)("%s exposes only a safe next step", async (code) => {
  const service: IntegrationContextService = {
    resolve: async () => ({
      status: "unavailable",
      code,
      message: "private provider detail /credential/file",
    }),
  };
  const result = await readIntegrationContext(
    service,
    "https://example.com/thread",
    new AbortController().signal,
  );
  expect(result).toMatchObject({ status: "unavailable", code, message: expect.any(String) });
  expect(JSON.stringify(result)).not.toContain("private");
  expect(JSON.stringify(result)).not.toContain("/credential/file");
});

test.each(["slack", "microsoft-teams"] as const)(
  "%s author/time formatting stays usable at the renderer limit",
  async (provider) => {
    const bodies = Array.from({ length: 10 }, () => "x".repeat(4000));
    const markdown =
      provider === "slack"
        ? formatSlackThreadContext({
            channelId: "C1",
            threadTs: "1728000000.000000",
            truncated: false,
            messages: bodies.map((text) => ({
              ts: "1728000000.000000",
              authorId: "U1",
              isBot: false,
              text,
            })),
          })
        : formatTeamsThreadContext({
            conversationKind: "channel",
            threadId: "thread",
            rootMessageId: "root",
            truncated: false,
            messages: bodies.map((text, index) => ({
              id: String(index),
              authorName: "Dana",
              createdDateTime: "2026-10-04T00:00:00Z",
              text,
            })),
          });
    expect(markdown.length).toBeGreaterThan(40_000);
    const document = {
      provider,
      url: "https://example.com/thread",
      title: "Thread",
      markdown,
      messageCount: 10,
      truncated: false,
    };
    const service: IntegrationContextService = {
      resolve: async () => ({ status: "resolved", document }),
    };
    const result = await readIntegrationContext(
      service,
      document.url,
      new AbortController().signal,
    );
    expect(IntegrationContextReadResultSchema.safeParse(result).success).toBe(true);
    expect(result).toMatchObject({
      status: "resolved",
      document: { markdown: markdown.slice(0, 40_000), truncated: true, messageCount: 10 },
    });
    expect(document.markdown).toBe(markdown);
    expect(document.truncated).toBe(false);
  },
);

test("agent-only providers are not projected through the closed wire provider enum", async () => {
  const signal = new AbortController().signal;
  const service: IntegrationContextService = {
    resolve: vi.fn(async () => ({
      status: "resolved",
      document: {
        provider: "gitlab",
        url: "https://gitlab.com/acme/web/-/issues/12",
        title: "GitLab acme/web #12: Pipeline fails",
        markdown: "Read this discussion",
        messageCount: 1,
        truncated: false,
      },
    })),
  };
  const result = await readIntegrationContext(
    service,
    "https://gitlab.com/acme/web/-/issues/12",
    signal,
  );
  expect(result).toMatchObject({ status: "unavailable", code: "unsupported_link" });
  expect(JSON.stringify(result)).not.toContain("Read this discussion");
  expect(IntegrationContextReadResultSchema.safeParse(result).success).toBe(true);
});
