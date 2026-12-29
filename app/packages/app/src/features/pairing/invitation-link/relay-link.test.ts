import { describe, expect, it } from "vitest";
import { clientPreviewInvitationLink } from "@/features/mobile-viewer/client-preview/invitation";
import { encodeTeamInvite } from "@getpaseo/protocol/team-member";
import { redirectSystemPath } from "./native-intent";
import { classifyScan } from "./scan-route";
import { teamInvitationLink } from "@/features/mobile-viewer/client-preview/team-invitation";
import { ownerInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";
import {
  RELAY_ACCEPT_PATHS,
  RELAY_DESKTOP_DOWNLOAD_URL,
  RELAY_LINK_ORIGIN,
  RELAY_LINK_PATH,
  RELAY_LINK_URL,
  RELAY_RELEASES_URL,
  relayDesktopDownloadUrl,
  isMobileBrowser,
  parseRelayInvitationLink,
  parseRelayLinkParam,
  relayLandingHref,
  relayWebFragment,
  relayWebLinkFromDeepLink,
  shareableInvitationLink,
} from "./relay-link";

const offer = {
  serverId: "synthetic-host",
  daemonPublicKeyB64: "synthetic-public-key",
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};

const ownerInvitation = {
  kind: "amble-owner-v1" as const,
  code: "123456",
  permissions: ["workspace.read" as const, "workspace.write" as const],
  offer,
};

const viewerInvitation = {
  code: "synthetic-viewer-code",
  offer: {
    version: 2 as const,
    serverId: "synthetic-host",
    daemonPublicKeyB64: "synthetic-public-key",
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
  },
};

function ownerDeepLink() {
  return ownerInvitationLink(JSON.stringify(ownerInvitation));
}

describe("relay link shape", () => {
  it("turns an owner deep link into an https landing link with the same fragment", () => {
    const deepLink = ownerDeepLink();
    const shareLink = shareableInvitationLink(deepLink);
    expect(shareLink.startsWith(`${RELAY_LINK_URL}#offer=`)).toBe(true);
    const parsed = parseRelayInvitationLink(shareLink);
    expect(parsed.status).toBe("valid");
    if (parsed.status !== "invalid") expect(parsed.invitation.deepLink).toBe(deepLink);
  });

  it.each([
    ["viewer", "invite", () => clientPreviewInvitationLink(viewerInvitation)],
    [
      "team",
      "teaminvite",
      () =>
        teamInvitationLink({
          code: "synthetic-team-code",
          teamId: "synthetic-team",
          expiresAt: Date.now() + 3_600_000,
          offer,
        }),
    ],
  ])("turns a %s deep link into an https link on the live origin", (_kind, key, make) => {
    const deepLink = make();
    const shareLink = shareableInvitationLink(deepLink);
    expect(shareLink.startsWith(`${RELAY_LINK_ORIGIN}/`)).toBe(true);
    expect(shareLink).toContain(`#${key}=`);
    const parsed = parseRelayInvitationLink(shareLink);
    expect(parsed.status).toBe("valid");
    if (parsed.status !== "invalid") {
      expect(parsed.invitation.deepLink).toBe(deepLink);
      expect(parsed.invitation.webLink).toBe(shareLink);
      expect(new URL(shareLink).pathname.replace(/\/+$/, "")).toBe(
        String(relayLandingHref(parsed.invitation.fragment)).split("#")[0],
      );
    }
  });

  it("keeps every kind on the chooser", () => {
    expect(relayLandingHref("offer=abc")).toBe("/join#offer=abc");
    expect(relayLandingHref("invite=abc")).toBe("/join#invite=abc");
    expect(relayLandingHref("teaminvite=abc")).toBe("/join#teaminvite=abc");
  });

  it("rejects links that are not invitations", () => {
    expect(relayWebLinkFromDeepLink("lyre://account/callback?code=abc")).toBeNull();
    expect(relayWebLinkFromDeepLink("lyre://owner-lan#pin=abc")).toBeNull();
    expect(relayWebLinkFromDeepLink("lyre://host#offer=abc")).toBeNull();
    expect(relayWebLinkFromDeepLink("https://example.test/join#offer=abc")).toBeNull();
    expect(relayWebLinkFromDeepLink("lyre://pair#invite=abc")).toBeNull();
  });

  it("returns the deep link unchanged when it is not a shareable invitation", () => {
    const lanPin = "lyre://owner-lan#pin=synthetic";
    expect(shareableInvitationLink(lanPin)).toBe(lanPin);
  });

  it("keeps the payload in the fragment only and adds no credentials", () => {
    const shareLink = shareableInvitationLink(ownerDeepLink());
    const url = new URL(shareLink);
    expect(url.protocol).toBe("https:");
    expect(url.username).toBe("");
    expect(url.password).toBe("");
    expect(url.search).toBe("");
    expect(url.hash.startsWith("#offer=")).toBe(true);
    for (const forbidden of ["credential", "token", "secret", "apiKey", "authorization"]) {
      expect(shareLink.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }
  });

  it("detects phone/tablet browsers for the landing fallback", () => {
    expect(isMobileBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(true);
    expect(isMobileBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8)")).toBe(true);
    expect(isMobileBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe(false);
    expect(isMobileBrowser(undefined)).toBe(false);
  });
});

describe("relay link landing parse", () => {
  it("reports a missing fragment", () => {
    expect(parseRelayLinkParam(undefined)).toEqual({ status: "missing" });
    expect(parseRelayLinkParam("")).toEqual({ status: "missing" });
  });

  it("reports an invalid fragment or array of fragments", () => {
    expect(parseRelayLinkParam("invite=not-base64")).toEqual({ status: "invalid" });
    expect(parseRelayLinkParam(["invite=one", "invite=two"])).toEqual({ status: "invalid" });
  });

  it("reports an expired team invitation honestly", () => {
    const fragment = teamInvitationLink({
      code: "synthetic-team-code",
      teamId: "synthetic-team",
      expiresAt: Date.now() - 1000,
      offer,
    }).split("#")[1];
    const parsed = parseRelayLinkParam(fragment!);
    expect(parsed.status).toBe("expired");
  });
});

describe("shared https relay link", () => {
  it("reads the fragment from the landing path, the daemon root path and any other path", () => {
    expect(relayWebFragment("https://app.lyrestudio.net/join#offer=abc")).toBe("offer=abc");
    expect(relayWebFragment("https://app.lyrestudio.net/#offer=abc")).toBe("offer=abc");
    expect(relayWebFragment("https://app.lyrestudio.net/old/path#invite=abc")).toBe("invite=abc");
    expect(relayWebFragment("https://app.lyrestudio.net/old/path#teaminvite=abc")).toBe(
      "teaminvite=abc",
    );
    expect(relayWebFragment("https://app.lyrestudio.net/old/path#developer=abc")).toBeNull();
  });

  it("ignores a custom scheme, a missing fragment, an unknown key and an oversized link", () => {
    expect(relayWebFragment("lyre://pair#offer=abc")).toBeNull();
    expect(relayWebFragment("https://app.lyrestudio.net/join")).toBeNull();
    expect(relayWebFragment("https://app.lyrestudio.net/join#pin=abc")).toBeNull();
    expect(
      relayWebFragment(`https://app.lyrestudio.net/join#offer=${"a".repeat(8192)}`),
    ).toBeNull();
    expect(relayWebFragment(null)).toBeNull();
  });

  it("points every owner of a relay link at the same accept route", () => {
    expect(relayLandingHref("offer=abc")).toBe(`${RELAY_LINK_PATH}#offer=abc`);
    expect(RELAY_ACCEPT_PATHS).toEqual(["/join"]);
  });
});

describe("desktop download destination", () => {
  it("uses the permanent public Windows installer name independently of a private app version", () => {
    expect(RELAY_DESKTOP_DOWNLOAD_URL).toBe(
      "https://github.com/AmbleCode/amble-releases/releases/latest/download/Amble-Setup.exe",
    );
  });

  it("still resolves an explicit qualified stable version to its immutable versioned installer", () => {
    expect(relayDesktopDownloadUrl("0.1.8")).toBe(
      "https://github.com/AmbleCode/amble-releases/releases/download/v0.1.8/Amble-Foundation-Setup-0.1.8-x64.exe",
    );
    expect(relayDesktopDownloadUrl("0.1.8")).not.toContain("/latest/");
  });

  it("records that the permanent alias addresses the Latest release, not a pinned one", () => {
    const retained017Assets = new Set(["Amble-Setup.exe", "Amble-Foundation-Setup-0.1.7-x64.exe"]);
    const nextLatestAssets = new Set(["Amble-Foundation-Setup-0.1.8-x64.exe"]);
    const legacy = new URL(
      "https://github.com/AmbleCode/amble-releases/releases/latest/download/Amble-Setup.exe",
    );
    const permanent = new URL(RELAY_DESKTOP_DOWNLOAD_URL);
    expect(permanent.href).toBe(legacy.href);
    expect(retained017Assets.has(legacy.pathname.split("/").at(-1)!)).toBe(true);
    // The release staging step must publish Amble-Setup.exe on every Latest release
    // (docs/releases/permanent-download-links.md); a versioned-only release has none.
    expect(nextLatestAssets.has(legacy.pathname.split("/").at(-1)!)).toBe(false);
    expect(permanent.pathname).toContain("/releases/latest/download/");
    expect(
      nextLatestAssets.has(new URL(relayDesktopDownloadUrl("0.1.8")).pathname.split("/").at(-1)!),
    ).toBe(true);
    expect(RELAY_RELEASES_URL).toBe("https://github.com/AmbleCode/amble-releases/releases");
  });

  it("denies private versions, paths, arbitrary URLs and malformed versions", () => {
    for (const version of [
      "",
      "0.1.8-test",
      "v0.1.8",
      "01.1.8",
      "../../0.1.8",
      "0.1.8\n",
      "0.1.8?next=elsewhere",
      "https://elsewhere.example/setup.exe",
    ]) {
      expect(() => relayDesktopDownloadUrl(version)).toThrow("DESKTOP_DOWNLOAD_VERSION_INVALID");
    }
  });

  it("keeps the direct installer on the public release repository over HTTPS", () => {
    const url = new URL(RELAY_DESKTOP_DOWNLOAD_URL);
    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe("github.com");
    expect(url.pathname).toMatch(
      /^\/AmbleCode\/amble-releases\/releases\/latest\/download\/Amble-Setup\.exe$/,
    );
    expect(url.search).toBe("");
    expect(url.hash).toBe("");
    expect(url.username).toBe("");
    expect(url.password).toBe("");
  });

  it("retains the separate explicit release-index action", () => {
    expect(RELAY_RELEASES_URL).toBe("https://github.com/AmbleCode/amble-releases/releases");
    expect(RELAY_RELEASES_URL).not.toBe(RELAY_DESKTOP_DOWNLOAD_URL);
    expect(RELAY_RELEASES_URL).not.toMatch(/\/download\//);
  });
});

describe("team invite links", () => {
  const value = encodeTeamInvite({ code: "11111111-1111-4111-8111-111111111111" });
  const web = `${RELAY_LINK_URL}#member=${value}`;

  it("is reviewed on the invitation page, never accepted on sight", () => {
    expect(parseRelayInvitationLink(web).status).not.toBe("invalid");
    expect(classifyScan(web)).toEqual({ kind: "landing", fragment: `member=${value}` });
    expect(classifyScan(`lyre://team#member=${value}`)).toEqual({
      kind: "landing",
      fragment: `member=${value}`,
    });
    expect(redirectSystemPath({ path: `lyre://team#member=${value}`, initial: true })).toBe(
      `/join#member=${value}`,
    );
  });

  it("refuses a malformed one", () => {
    expect(parseRelayInvitationLink(`${RELAY_LINK_URL}#member=nonsense`).status).toBe("invalid");
    expect(classifyScan("lyre://team#member=nonsense")).toEqual({ kind: "unrecognized" });
  });
});
