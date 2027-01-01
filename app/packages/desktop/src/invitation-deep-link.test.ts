import { describe, expect, it } from "vitest";
import {
  parseInvitationDeepLink,
  parseInvitationDeepLinkFromArgv,
} from "./invitation-deep-link.js";

describe("invitation deep link parsing", () => {
  it("accepts the owner, app and team relay deep links", () => {
    const offer = "lyre://pair#offer=c3ludGhldGlj";
    const invite = "lyre-foundation://preview#invite=c3ludGhldGlj";
    const team = "lyre://preview#teaminvite=c3ludGhldGlj";
    expect(parseInvitationDeepLink(offer)).toBe(offer);
    expect(parseInvitationDeepLink(invite)).toBe(invite);
    expect(parseInvitationDeepLink(team)).toBe(team);
    const ambleOffer = "amble://pair#offer=c3ludGhldGlj";
    expect(parseInvitationDeepLink(ambleOffer)).toBe(ambleOffer);
    const ambleFoundation = "amble-foundation://pair#offer=c3ludGhldGlj";
    expect(parseInvitationDeepLink(ambleFoundation)).toBe(ambleFoundation);
  });

  it("accepts the local network invitation, so a clicked local link is not dropped", () => {
    for (const link of ["lyre://owner-lan#invite=abc", "amble://owner-lan#invite=abc"]) {
      expect(parseInvitationDeepLink(link)).toBe(link);
    }
    expect(parseInvitationDeepLink("lyre-foundation://owner-lan#invite=abc")).toBeNull();
    expect(parseInvitationDeepLink("lyre://pair#teaminvite=abc")).toBeNull();
  });

  it("rejects non-invitation, mismatched and malformed links", () => {
    expect(parseInvitationDeepLink("lyre://account/callback?code=abc")).toBeNull();
    expect(parseInvitationDeepLink("lyre://owner-lan#pin=abc")).toBeNull();
    expect(parseInvitationDeepLink("lyre://host#offer=abc")).toBeNull();
    expect(parseInvitationDeepLink("lyre://pair#invite=abc")).toBeNull();
    expect(parseInvitationDeepLink("lyre://preview#offer=abc")).toBeNull();
    expect(parseInvitationDeepLink("lyre://preview#invite=")).toBeNull();
    expect(parseInvitationDeepLink("lyre://preview#invite=a+b/c")).toBeNull();
    expect(parseInvitationDeepLink("https://lyrestudio.net/join#offer=abc")).toBeNull();
    expect(parseInvitationDeepLink(`lyre://pair#offer=${"a".repeat(9000)}`)).toBeNull();
  });

  it("finds an invitation link among Electron launch arguments", () => {
    expect(
      parseInvitationDeepLinkFromArgv([
        "C:\\Program Files\\Amble Foundation\\Amble Foundation.exe",
        "--no-sandbox",
        "lyre://pair#offer=c3ludGhldGlj",
      ]),
    ).toBe("lyre://pair#offer=c3ludGhldGlj");
  });

  it("returns null when no argument is an invitation", () => {
    expect(parseInvitationDeepLinkFromArgv(["app.exe", "--flag", "/tmp/project"])).toBeNull();
  });
});

it("reads a link the way Windows hands it over", () => {
  expect(parseInvitationDeepLink("lyre://pair/#offer=abc")).toBe("lyre://pair#offer=abc");
  expect(parseInvitationDeepLinkFromArgv(["Amble.exe", "amble://preview/#invite=abc"])).toBe(
    "amble://preview#invite=abc",
  );
  expect(parseInvitationDeepLink("lyre://owner-lan/#invite=abc")).toBe(
    "lyre://owner-lan#invite=abc",
  );
  expect(parseInvitationDeepLink("lyre://other/#offer=abc")).toBeNull();
});
