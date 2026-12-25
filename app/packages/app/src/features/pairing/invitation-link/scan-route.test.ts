/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { clientPreviewInvitationLink } from "@/features/mobile-viewer/client-preview/invitation";
import { relayWebLinkFromDeepLink } from "./relay-link";
import {
  classifyScan,
  shouldReportUnrecognized,
  UNRECOGNIZED_SCAN_COOLDOWN_MS,
} from "./scan-route";

const viewerInvitation = {
  code: "synthetic-viewer-code",
  offer: {
    version: 2 as const,
    serverId: "synthetic-host",
    daemonPublicKeyB64: "synthetic-public-key",
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
  },
};

describe("owner pairing payloads keep their existing path", () => {
  it.each([
    "amble://pair#offer=c3ludGhldGlj",
    "https://app.lyrestudio.net/join#offer=c3ludGhldGlj",
    "https://app.lyrestudio.net/#offer=c3ludGhldGlj",
    "amble://host#connect=c3ludGhldGlj",
    "relay://relay.lyrestudio.net:443/abc",
  ])("%s", (url) => {
    expect(classifyScan(url)).toEqual({ kind: "owner", url });
  });

  it("trims surrounding whitespace like the previous extractor", () => {
    expect(classifyScan("  amble://pair#offer=abc\n")).toEqual({
      kind: "owner",
      url: "amble://pair#offer=abc",
    });
  });
});

describe("invitation payloads", () => {
  it("opens the accept screen for an app invitation deep link", () => {
    const link = clientPreviewInvitationLink(viewerInvitation);
    expect(classifyScan(link)).toEqual({
      kind: "preview",
      fragment: link.slice(link.indexOf("#") + 1),
    });
  });

  it("opens the chooser for a shared https app invitation", () => {
    const web = relayWebLinkFromDeepLink(clientPreviewInvitationLink(viewerInvitation))!;
    expect(classifyScan(web).kind).toBe("landing");
  });
});

describe("unrecognized payloads are rejected, not ignored", () => {
  it.each([
    ["plain text", "hello world"],
    ["a web page", "https://example.com/menu"],
    ["a web page with an unrelated fragment", "https://example.com/#section=1"],
    ["a developer fragment on a foreign scheme", "http://example.com/#developer=abc"],
    ["a wrong authority for the key", "amble://preview#developer=abc"],
    ["a malformed developer fragment", "amble://pair#developer=not-a-valid-payload"],
    ["an empty developer fragment", "amble://pair#developer="],
    ["a malformed app invitation", "amble://preview#invite=%%%"],
    [
      "a shared https link with a malformed fragment",
      "https://app.lyrestudio.net/join#developer=zzz",
    ],
    ["raw JSON", '{"kind":"amble-developer-v1"}'],
    ["an oversized payload", `amble://pair#developer=${"A".repeat(9000)}`],
  ])("%s", (_name, data) => {
    expect(classifyScan(data)).toEqual({ kind: "unrecognized" });
  });

  it.each([undefined, null, 42, "", "   "])("ignores empty or non-string frame %j", (data) => {
    expect(classifyScan(data)).toEqual({ kind: "ignore" });
  });
});

describe("unrecognized-scan cooldown", () => {
  it("reports the first scan and suppresses repeats inside the window", () => {
    expect(shouldReportUnrecognized(null, 1000)).toBe(true);
    expect(shouldReportUnrecognized(1000, 1000 + UNRECOGNIZED_SCAN_COOLDOWN_MS - 1)).toBe(false);
    expect(shouldReportUnrecognized(1000, 1000 + UNRECOGNIZED_SCAN_COOLDOWN_MS)).toBe(true);
  });
});
