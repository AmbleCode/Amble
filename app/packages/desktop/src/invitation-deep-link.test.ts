import { describe, expect, it } from "vitest";
import {
  parseInvitationDeepLink,
  parseInvitationDeepLinkFromArgv,
} from "./invitation-deep-link.js";

describe("invitation deep link parsing", () => {
  it("accepts the owner, app and team relay deep links", () => {
    const offer = "amble://pair#offer=c3ludGhldGlj";
    const invite = "amble-foundation://preview#invite=c3ludGhldGlj";
    const team = "amble://preview#teaminvite=c3ludGhldGlj";
    expect(parseInvitationDeepLink(offer)).toBe(offer);
    expect(parseInvitationDeepLink(invite)).toBe(invite);
    expect(parseInvitationDeepLink(team)).toBe(team);
    const ambleOffer = "amble://pair#offer=c3ludGhldGlj";
    expect(parseInvitationDeepLink(ambleOffer)).toBe(ambleOffer);
    const ambleFoundation = "amble-foundation://pair#offer=c3ludGhldGlj";
    expect(parseInvitationDeepLink(ambleFoundation)).toBe(ambleFoundation);
  });

  it("rejects non-invitation, mismatched and malformed links", () => {
    expect(parseInvitationDeepLink("amble://account/callback?code=abc")).toBeNull();
    expect(parseInvitationDeepLink("amble://owner-lan#pin=abc")).toBeNull();
    expect(parseInvitationDeepLink("amble://host#offer=abc")).toBeNull();
    expect(parseInvitationDeepLink("amble://pair#invite=abc")).toBeNull();
    expect(parseInvitationDeepLink("amble://preview#offer=abc")).toBeNull();
    expect(parseInvitationDeepLink("amble://preview#invite=")).toBeNull();
    expect(parseInvitationDeepLink("amble://preview#invite=a+b/c")).toBeNull();
    expect(parseInvitationDeepLink("https://lyrestudio.net/join#offer=abc")).toBeNull();
    expect(parseInvitationDeepLink(`amble://pair#offer=${"a".repeat(9000)}`)).toBeNull();
  });

  it("finds an invitation link among Electron launch arguments", () => {
    expect(
      parseInvitationDeepLinkFromArgv([
        "C:\\Program Files\\Amble Foundation\\Amble Foundation.exe",
        "--no-sandbox",
        "amble://pair#offer=c3ludGhldGlj",
      ]),
    ).toBe("amble://pair#offer=c3ludGhldGlj");
  });

  it("returns null when no argument is an invitation", () => {
    expect(parseInvitationDeepLinkFromArgv(["app.exe", "--flag", "/tmp/project"])).toBeNull();
  });
});
