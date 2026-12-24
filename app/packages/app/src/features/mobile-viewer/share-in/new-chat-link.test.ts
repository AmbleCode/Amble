import { describe, expect, it } from "vitest";
import { isShareInEntryUrl } from "./model";
import { NEW_CHAT_LINK_MAX_TEXT, isNewChatLinkUrl, parseNewChatLink } from "./new-chat-link";

describe("new chat links", () => {
  it("reads the text from every Amble scheme", () => {
    for (const scheme of ["amble", "amble-foundation", "AMBLE"]) {
      expect(parseNewChatLink(`${scheme}://new?text=Fix%20the%20build`)).toEqual({
        kind: "text",
        text: "Fix the build",
      });
    }
    expect(parseNewChatLink("amble://new/?text=a+b")).toEqual({ kind: "text", text: "a b" });
  });

  it("never asks to send, and ignores the other parts", () => {
    expect(parseNewChatLink("amble://new?send=1&profile=x&title=T&text=hi")).toEqual({
      kind: "text",
      text: "hi",
    });
  });

  it("keeps the first text, line breaks and tabs, and drops other control characters", () => {
    expect(parseNewChatLink("amble://new?text=one%0D%0Atwo%09%00x&text=second")).toEqual({
      kind: "text",
      text: "one\ntwo\tx",
    });
  });

  it("starts nothing for other links, empty text or a malformed query", () => {
    expect(parseNewChatLink("amble://new")).toBeNull();
    expect(parseNewChatLink("amble://new?text=%20%20")).toBeNull();
    expect(parseNewChatLink("amble://new?text=%E0%A4%A")).toBeNull();
    expect(parseNewChatLink("amble://news?text=hi")).toBeNull();
    expect(parseNewChatLink("amble://new/chat?text=hi")).toBeNull();
    expect(parseNewChatLink("https://example.com/new?text=hi")).toBeNull();
  });

  it("refuses a text that is too long instead of cutting it", () => {
    const long = "a".repeat(NEW_CHAT_LINK_MAX_TEXT + 1);
    expect(parseNewChatLink(`amble://new?text=${long}`)).toEqual({ kind: "tooLong" });
    const fits = "a".repeat(NEW_CHAT_LINK_MAX_TEXT);
    expect(parseNewChatLink(`amble://new?text=${fits}`)).toEqual({ kind: "text", text: fits });
  });

  it("is not a route, so the router lands on the start screen", () => {
    expect(isNewChatLinkUrl("amble://new")).toBe(true);
    expect(isShareInEntryUrl("amble://new?text=hi")).toBe(true);
    expect(isShareInEntryUrl("amble://dataUrl=ambleShareKey")).toBe(true);
    expect(isShareInEntryUrl("amble://preview?x=1")).toBe(false);
  });
});
