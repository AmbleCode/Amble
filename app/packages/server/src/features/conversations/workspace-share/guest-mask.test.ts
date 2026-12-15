import { parseWorkspaceShareLink } from "@getpaseo/protocol/workspace-share";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { maskForGuest } from "./guest-mask.js";
import { AGENT, settled, shareFixture, type ShareFixture } from "./fixtures.js";

// Built here so no credential-shaped literal is committed.
const token = `ghp_${"a1B2".repeat(9)}`;
const env = ["PORT=3000", `GITHUB_TOKEN=${token}`, "DB_PASSWORD=hunter2"];
const read = (): GuestItem => ({
  type: "tool",
  callId: "call-1",
  name: "Read",
  status: "completed",
  summary: ".env",
  detail: { kind: "read", path: ".env", content: { lines: [...env], truncated: false } },
});
const reply = (text: string): GuestItem => ({ type: "assistant_message", text });

let f: ShareFixture;
beforeEach(async () => {
  f = await shareFixture();
});
afterEach(async () => {
  await f.dispose();
});

describe("SL-17 Secrets are masked for guests", () => {
  it.each(["view", "send"] as const)(
    "masks history and live rows on a %s link, leaving the chat's own rows alone",
    async (mode) => {
      const history = [read(), reply(`The token is ${token}`)];
      f.state.history = { items: history, through: { epoch: "e", seq: 1 } };
      const { invitation } = await f.service.create(AGENT, true, { mode });
      const { port } = await f.enter(parseWorkspaceShareLink(invitation));
      f.row({ type: "item", item: read(), position: { epoch: "e", seq: 2 } });
      await settled(() => port.items().length === 3);

      const sent = JSON.stringify(port.frames);
      expect(sent).not.toContain(token);
      expect(sent).not.toContain("hunter2");
      expect(sent).toContain("PORT=3000");
      expect(sent).toContain("GITHUB_TOKEN=[redacted]");
      expect(history[0]).toEqual(read());
    },
  );

  it("masks a private key that spans many lines", () => {
    const armor = (edge: string) => `-----${edge} PRIVATE KEY-----`;
    const lines = [`+${armor("BEGIN")}`, "+MIIBVAIBADANBg", `+${armor("END")}`, "+after"];
    const masked = maskForGuest({ diff: { lines, truncated: false } });
    expect(masked.diff.lines).toEqual(["+[redacted private key]", "+after"]);
    expect(masked.diff.truncated).toBe(false);
  });
});
