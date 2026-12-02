import { describe, expect, test } from "vitest";
import { classifyTeamsConversation, parseTeamsMessageLink } from "./links.js";

describe("parseTeamsMessageLink", () => {
  test("parses a channel message link with a team id", () => {
    expect(
      parseTeamsMessageLink(
        "https://teams.microsoft.com/l/message/19%3Aabc%40thread.tacv2/1700000000000?groupId=team-1&tenantId=tenant-1",
      ),
    ).toEqual({
      threadId: "19:abc@thread.tacv2",
      messageId: "1700000000000",
      teamId: "team-1",
      parentMessageId: null,
    });
  });

  test("parses a reply link and its parent", () => {
    expect(
      parseTeamsMessageLink(
        "https://teams.microsoft.com/l/message/19%3Aabc%40thread.tacv2/1700000000001?groupId=team-1&parentMessageId=1700000000000",
      ),
    ).toMatchObject({ messageId: "1700000000001", parentMessageId: "1700000000000" });
  });

  test("reads the team id from the context JSON", () => {
    const context = encodeURIComponent(JSON.stringify({ groupId: "team-2" }));
    expect(
      parseTeamsMessageLink(
        `https://teams.microsoft.com/l/message/19%3Aabc%40thread.tacv2/1700000000000?context=${context}`,
      ),
    ).toMatchObject({ teamId: "team-2" });
  });

  test("accepts the cloud.microsoft host", () => {
    expect(
      parseTeamsMessageLink(
        "https://teams.cloud.microsoft/l/message/19%3Aabc%40thread.tacv2/1700000000000?groupId=team-1",
      ),
    ).toMatchObject({ threadId: "19:abc@thread.tacv2" });
  });

  test("rejects non-Teams hosts and non-message links", () => {
    expect(
      parseTeamsMessageLink(
        "https://example.com/l/message/19%3Aabc%40thread.tacv2/1700000000000?groupId=team-1",
      ),
    ).toBeNull();
    expect(parseTeamsMessageLink("https://teams.microsoft.com/l/channel/19%3Aabc")).toBeNull();
    expect(
      parseTeamsMessageLink(
        "https://teams.microsoft.com/l/message/19%3Aabc%40thread.tacv2/not-a-number?groupId=team-1",
      ),
    ).toBeNull();
  });
});

describe("classifyTeamsConversation", () => {
  test("classifies channel and chat links", () => {
    expect(
      classifyTeamsConversation({
        threadId: "19:abc@thread.tacv2",
        messageId: "1",
        teamId: "team-1",
        parentMessageId: null,
      }),
    ).toBe("channel");
    expect(
      classifyTeamsConversation({
        threadId: "19:abc@thread.v2",
        messageId: "1",
        teamId: null,
        parentMessageId: null,
      }),
    ).toBe("chat");
    expect(
      classifyTeamsConversation({
        threadId: "19:abc@unq.gbl.spaces",
        messageId: "1",
        teamId: null,
        parentMessageId: null,
      }),
    ).toBe("chat");
  });

  test("returns null when the link identifies neither", () => {
    expect(
      classifyTeamsConversation({
        threadId: "opaque",
        messageId: "1",
        teamId: null,
        parentMessageId: null,
      }),
    ).toBeNull();
  });
});
