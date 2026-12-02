import { describe, expect, test } from "vitest";
import { normalizeSlackTs, parseSlackMessageLink } from "./links.js";

describe("parseSlackMessageLink", () => {
  test("parses an archive permalink", () => {
    expect(
      parseSlackMessageLink("https://acme.slack.com/archives/C0123456789/p1700000000123456"),
    ).toEqual({
      channelId: "C0123456789",
      messageTs: "1700000000.123456",
      threadTs: null,
    });
  });

  test("keeps the thread root from thread_ts", () => {
    expect(
      parseSlackMessageLink(
        "https://acme.slack.com/archives/C0123456789/p1700000123456789?thread_ts=1700000000.123456&cid=C0123456789",
      ),
    ).toEqual({
      channelId: "C0123456789",
      messageTs: "1700000123.456789",
      threadTs: "1700000000.123456",
    });
  });

  test("parses a client thread URL", () => {
    expect(
      parseSlackMessageLink(
        "https://app.slack.com/client/T0123456789/C0123456789/thread/C0123456789-1700000000.123456",
      ),
    ).toEqual({
      channelId: "C0123456789",
      messageTs: "1700000000.123456",
      threadTs: "1700000000.123456",
    });
  });

  test("rejects a client URL without a thread", () => {
    expect(
      parseSlackMessageLink("https://app.slack.com/client/T0123456789/C0123456789"),
    ).toBeNull();
  });

  test("rejects other hosts and malformed links", () => {
    expect(
      parseSlackMessageLink("https://example.com/archives/C0123456789/p1700000000123456"),
    ).toBeNull();
    expect(parseSlackMessageLink("https://acme.slack.com/archives/C0123456789/p123")).toBeNull();
    expect(parseSlackMessageLink("not a url")).toBeNull();
  });
});

describe("normalizeSlackTs", () => {
  test("normalizes compact, dotted and p-prefixed timestamps", () => {
    expect(normalizeSlackTs("1700000000123456")).toBe("1700000000.123456");
    expect(normalizeSlackTs("1700000000.123456")).toBe("1700000000.123456");
    expect(normalizeSlackTs("p1700000000123456")).toBe("1700000000.123456");
    expect(normalizeSlackTs("p1700000000.123456")).toBe("1700000000.123456");
  });

  test("rejects values that are not Slack timestamps", () => {
    expect(normalizeSlackTs("")).toBeNull();
    expect(normalizeSlackTs("yesterday")).toBeNull();
    expect(normalizeSlackTs(undefined)).toBeNull();
  });
});
