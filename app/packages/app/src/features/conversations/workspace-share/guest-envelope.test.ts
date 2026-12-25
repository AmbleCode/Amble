import { describe, expect, it } from "vitest";
import { parseGuestEnvelope } from "./guest-envelope";

const NOTICE =
  "A guest watching this session through a shared link sent the message below. They are not the owner of this session.";

describe("parseGuestEnvelope", () => {
  it("returns the guest's name and words", () => {
    const wrapped = `${NOTICE}\n<collab-guest-message from="Test guest">\nguest says hi\n</collab-guest-message>`;
    expect(parseGuestEnvelope(wrapped)).toEqual({ sender: "Test guest", text: "guest says hi" });
  });

  it("unescapes what the host escaped", () => {
    const wrapped = `${NOTICE}\n<collab-guest-message from="A &amp; B">\n1 &lt; 2 &quot;ok&quot;\n</collab-guest-message>`;
    expect(parseGuestEnvelope(wrapped)).toEqual({ sender: "A & B", text: '1 < 2 "ok"' });
  });

  it("leaves the owner's own prompts alone", () => {
    expect(parseGuestEnvelope("hello")).toBeNull();
    expect(parseGuestEnvelope(`${NOTICE}\nno tag`)).toBeNull();
  });
});
