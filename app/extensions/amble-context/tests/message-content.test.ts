import { expect, test } from "vitest";
import type { Document } from "../shared/actions";
import { messageContent } from "../shared/message-content";
import { attachmentText, citation, countLabel } from "../shared/presentation";

const time = "2026-10-04T12:00:00.000Z";
function document(markdown: string, overrides: Partial<Document> = {}): Document {
  return {
    provider: "slack",
    url: "https://acme.slack.com/archives/C1/p1234567890123456",
    title: "Slack thread in channel C1",
    markdown,
    messageCount: 1,
    truncated: false,
    readAt: time,
    ...overrides,
  };
}
const threadFooter = "_The thread was truncated to fit the context limit._";
const readerFooter = "_Context was truncated to fit the read limit._";
const slack = (body: string) =>
  `Slack thread in channel C1 (1 message)\n\n**@U1** (${time}):\n${body}`;

test("projects all 12 genuine Slack messages with exact identifiers, times and bodies", () => {
  const blocks = Array.from({ length: 12 }, (_, i) => `**@U${i}** (${time}):\nMessage ${i + 1}`);
  const d = document(`Slack thread in channel C1 (12 messages)\n\n${blocks.join("\n\n")}`, {
    messageCount: 12,
  });
  const result = messageContent(d);
  expect(result.context).toBe("Slack thread in channel C1 (12 messages)");
  expect(result.footer).toBe("");
  expect(result.messages).toEqual(
    blocks.map((_, i) => ({
      key: `message-${i}`,
      author: `@U${i}`,
      timestamp: time,
      body: `Message ${i + 1}`,
    })),
  );
  expect(new Set(result.messages?.map((message) => message.key)).size).toBe(12);
  expect(countLabel(d)).toBe("12 messages");
});

test.each(["channel", "chat"])(
  "reads the actual Teams %s format without inventing missing timestamps",
  (kind) => {
    const d = document(
      `Microsoft Teams ${kind} thread (2 messages)\n\n**Ada Lovelace** (${time}):\nHello\n\n**Deleted user**:\nReply\n\n${threadFooter}`,
      { provider: "microsoft-teams", messageCount: 2, truncated: true },
    );
    expect(messageContent(d)).toEqual({
      context: `Microsoft Teams ${kind} thread (2 messages)`,
      footer: threadFooter,
      messages: [
        { key: "message-0", author: "Ada Lovelace", timestamp: time, body: "Hello" },
        { key: "message-1", author: "Deleted user", timestamp: null, body: "Reply" },
      ],
    });
  },
);

test.each(["unknown", "bot", "@U1"])(
  "preserves the Slack formatter's %s author and absent time",
  (author) => {
    const d = document(`Slack thread in channel C1 (1 message)\n\n**${author}**:\nHello`);
    expect(messageContent(d).messages?.[0]).toMatchObject({
      author,
      timestamp: null,
      body: "Hello",
    });
  },
);

const commonForms = [
  {
    provider: "discord" as const,
    title: "Discord conversation in channel 123",
    notice:
      "Excerpt around linked message 456; nearby channel messages may be separate discussions. Attachments and embeds are not read.",
  },
  {
    provider: "linear" as const,
    title: "Linear ENG-1: Fix",
    notice:
      "Issue description and up to 49 recent comments, ordered by creation time. Comment links resolve the issue; a particular comment may be outside this excerpt. Attachments are not downloaded.",
  },
  {
    provider: "github" as const,
    title: "GitHub owner/repo #1: Fix",
    notice:
      "Issue description and the first 49 conversation comments. Comment links resolve the issue; the linked comment may be outside this excerpt. Attachments are not downloaded.",
  },
  {
    provider: "github" as const,
    title: "GitHub owner/repo #2: Fix",
    notice:
      "Pull request description and the first 16 conversation comments, reviews and inline comments from each list. Comment links resolve the pull request; the linked comment may be outside this excerpt. Diffs, files and attachments are not downloaded.",
  },
];
test.each(commonForms)(
  "reads actual $provider common-reader context and footer separately",
  ({ provider, title, notice }) => {
    const d = document(
      `${title}\n\n${notice}\n\n**Source author** (${time}) [entry-1]:\nFirst\n\n**Deleted user** () [entry-2]:\nSecond\n\n${readerFooter}`,
      { provider, title, messageCount: 2, truncated: true },
    );
    const result = messageContent(d);
    expect(result.context).toBe(`${title}\n\n${notice}`);
    expect(result.footer).toBe(readerFooter);
    expect(
      result.messages?.map(({ author, timestamp, body }) => ({ author, timestamp, body })),
    ).toEqual([
      { author: "Source author", timestamp: time, body: "First" },
      { author: "Deleted user", timestamp: null, body: "Second" },
    ]);
    expect(countLabel(d)).toBe(provider === "discord" ? "2 messages" : "2 entries");
  },
);

test("preserves multiline markdown and whitespace inside message bodies", () => {
  const body =
    "# Heading\n\nA **bold** word\n- one\n- two\n\n> quoted text\n\n```ts\nconst value = 1;\n```\n  spaced";
  expect(messageContent(document(slack(body))).messages?.[0]?.body).toBe(body);
});

test.each(["discord", "linear", "github"] as const)(
  "a host notice copy edit does not hide valid %s entry blocks",
  (provider) => {
    const title = "Returned conversation";
    const notice = "Updated reader scope explanation from a newer host.";
    const d = document(
      `${title}\n\n${notice}\n\n**Source author** (${time}) [entry-1]:\nFirst message\n\n**Source author** (${time}) [entry-2]:\nSecond message`,
      { provider, title, messageCount: 2 },
    );
    expect(messageContent(d).messages?.map((message) => message.body)).toEqual([
      "First message",
      "Second message",
    ]);
    expect(messageContent(d).context).toBe(`${title}\n\n${notice}`);
  },
);

test.each([
  "A quote\n\n**@U2** (2026-10-04T13:00:00Z):\nEmbedded message",
  "```\n**@U2** (2026-10-04T13:00:00Z):\n```",
  "> **@U2**: embedded header",
  "Before\n**@U2**:\nNot a formatter boundary",
  "**@U2** (clipped:",
  "**@U2",
  `Source quoted footer: ${threadFooter}`,
])("falls back for ambiguous header-like body content: %s", (body) => {
  const d = document(slack(body));
  expect(messageContent(d).messages).toBeNull();
  expect(countLabel(d)).toBe("Source excerpt");
  expect(d.markdown).toBe(slack(body));
});

test.each([
  document(slack("Body"), { messageCount: 12 }),
  document("Slack thread in channel C1 (12 messages)\n\n**@U1**:\nBody", { messageCount: 1 }),
  document("**@U1**:\nMissing context"),
  document("Slack thread in channel C1 (1 message)\n\nBody without author"),
  document(slack("Clipped body"), { truncated: true }),
  document("Slack thread in channel C1 (1 message)\n\n**@U1** (2026-10"),
])("falls back for count mismatch, missing/clipped headers or clipped partial reads", (d) => {
  expect(messageContent(d)).toEqual({ messages: null, context: "", footer: "" });
  expect(countLabel(d)).toBe("Source excerpt");
});

test("a bounded partial thread with a complete host footer can still show its genuine messages", () => {
  const d = document(`${slack("Body")}\n\n${threadFooter}`, { truncated: true });
  expect(messageContent(d).messages).toHaveLength(1);
  expect(countLabel(d)).toBe("1 message");
});

test("Notion remains raw page content even with chat-like markdown", () => {
  const d = document(
    `Notion: Page\n\nPage content\n\n${slack("Body")}\n\n_Page content is incomplete or truncated. Open the page in Notion for omitted content._`,
    { provider: "notion", truncated: true },
  );
  expect(messageContent(d).messages).toBeNull();
  expect(countLabel(d)).toBe("Page content");
});

test("projection leaves copy/attachment markdown exact and citation keeps provenance and read status", () => {
  const d = document(`${slack("Exact\n\nbody")}\n\n${threadFooter}`, { truncated: true });
  const original = d.markdown;
  messageContent(d);
  expect(d.markdown).toBe(original);
  expect(attachmentText(d).endsWith(original)).toBe(true);
  expect(citation(d)).toContain(d.url);
  expect(citation(d)).toContain(`Partial excerpt · Read ${time}`);
  expect(citation(d)).toContain("Slack");
});
