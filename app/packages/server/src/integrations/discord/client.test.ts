import { describe, expect, test, vi } from "vitest";
import { fetchDiscordContext, parseDiscordMessageLink } from "./index.js";

const link = { guildId: "123", channelId: "456", messageId: "789" };
const message = (id = "789", content = "Release discussion") => ({
  id,
  channel_id: "456",
  content,
  timestamp: "2026-10-02T12:00:00.000Z",
  author: { id: "100", username: "ada", global_name: "Ada" },
});
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
function transport(messages = [message()]) {
  return vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/channels/456")) return json({ id: "456", guild_id: "123" });
    if (path.endsWith("/messages/789")) return json(message());
    return json(messages);
  });
}

describe("Discord documented context reader", () => {
  test.each(["discord.com", "canary.discord.com", "ptb.discord.com", "discordapp.com"])(
    "accepts server message links on %s",
    (host) => {
      expect(parseDiscordMessageLink(`https://${host}/channels/123/456/789`)).toEqual(link);
    },
  );
  test.each([
    "https://discord.com.evil.test/channels/123/456/789",
    "http://discord.com/channels/123/456/789",
    "https://token@discord.com/channels/123/456/789",
    "https://discord.com:444/channels/123/456/789",
    "https://discord.com/channels/@me/456/789",
    "https://discord.com/channels/123/456",
    "https://discord.com/channels/123/%2e%2e/789",
    "https://discord.com/channels/123/456/%2f789",
    "https://discord.com/channels/123/456/789/extra",
  ])("refuses unsupported/hostile link %s", (url) =>
    expect(parseDiscordMessageLink(url)).toBeNull(),
  );

  test("uses fixed REST v10 endpoints and Bot auth; retains the exact target and sorts chronologically", async () => {
    const before = { ...message("788", "Earlier"), timestamp: "2026-10-02T11:00:00.000Z" };
    const fetchImpl = transport([message(), before]);
    const context = await fetchDiscordContext({ token: "fake-bot-secret", link, fetchImpl });
    expect(context.messageCount).toBe(2);
    expect(context.markdown.indexOf("Earlier")).toBeLessThan(
      context.markdown.indexOf("Release discussion"),
    );
    expect(context.markdown).toContain("separate discussions");
    expect(context.truncated).toBe(false);
    expect(fetchImpl.mock.calls.map(([url]) => String(url))).toEqual([
      "https://discord.com/api/v10/channels/456",
      "https://discord.com/api/v10/channels/456/messages/789",
      "https://discord.com/api/v10/channels/456/messages?around=789&limit=50",
    ]);
    for (const [, init] of fetchImpl.mock.calls) {
      expect(init).toMatchObject({ method: "GET", redirect: "error" });
      expect(new Headers(init?.headers).get("authorization")).toBe("Bot fake-bot-secret");
    }
    expect(JSON.stringify(context)).not.toContain("fake-bot-secret");
  });
  test("does not hide an omitted target, empty text, or a bounded window", async () => {
    const fetchImpl = transport(
      Array.from({ length: 50 }, (_, i) =>
        message(String(800 + i), i === 0 ? "" : "x".repeat(5_000)),
      ),
    );
    const context = await fetchDiscordContext({ token: "fake", link, fetchImpl });
    expect(context.truncated).toBe(true);
    expect(context.markdown.length).toBeLessThanOrEqual(40_000);
    expect(context.messageCount).toBeLessThanOrEqual(50);
    expect(context.markdown).toContain("Release discussion");
    expect(context.markdown).toContain("Message Content intent");
    expect(context.markdown).toContain("truncated");
  });
  test("refuses a guild mismatch before fetching messages", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => json({ id: "456", guild_id: "other" }));
    await expect(fetchDiscordContext({ token: "fake", link, fetchImpl })).rejects.toMatchObject({
      code: "not_found",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
  test.each(["wrong-target", "wrong-channel", "malformed-list"])(
    "rejects %s response data",
    async (kind) => {
      const base = transport();
      const fetchImpl: typeof fetch = async (url, init) => {
        if (String(url).endsWith("/messages/789") && kind !== "malformed-list")
          return json({ ...message(), [kind === "wrong-target" ? "id" : "channel_id"]: "111" });
        if (String(url).includes("?around=") && kind === "malformed-list")
          return json({ messages: [] });
        return base(url, init);
      };
      await expect(fetchDiscordContext({ token: "fake", link, fetchImpl })).rejects.toMatchObject({
        code: "invalid_response",
      });
    },
  );
});
