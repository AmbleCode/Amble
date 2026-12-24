/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { clientPreviewInvitationLink } from "@/features/mobile-viewer/client-preview/invitation";
import { dispatchInvitationUrl, isRelayLandingUrl } from "./dispatch";

vi.mock("@/features/mobile-viewer/client-preview", async () => ({
  ...(await import("../../mobile-viewer/client-preview/invitation")),
  getClientPreviewBridge: () => undefined,
}));

const viewerInvitation = {
  code: "synthetic-viewer-code",
  offer: {
    version: 2 as const,
    serverId: "synthetic-host",
    daemonPublicKeyB64: "synthetic-public-key",
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
  },
};

function input(overrides: Partial<Parameters<typeof dispatchInvitationUrl>[0]> = {}) {
  return {
    url: null,
    native: false,
    bridge: undefined,
    upsertDaemonFromOfferUrl: vi.fn(async () => ({ serverId: "synthetic-host" })),
    isActive: () => true,
    onPreviewSaved: vi.fn(),
    onOfferSaved: vi.fn(),
    onRelayLanding: vi.fn(),
    ...overrides,
  } satisfies Parameters<typeof dispatchInvitationUrl>[0];
}

describe("relay landing guard", () => {
  it("recognizes the landing path across schemes", () => {
    expect(isRelayLandingUrl("https://app.lyrestudio.net/join#offer=abc")).toBe(true);
    expect(isRelayLandingUrl("https://app.lyrestudio.net/join/")).toBe(true);
    expect(isRelayLandingUrl("https://app.lyrestudio.net/preview#invite=abc")).toBe(false);
    expect(isRelayLandingUrl("amble://pair#offer=abc")).toBe(false);
  });

  it("never enrolls from the landing route", () => {
    const args = input({ url: "https://app.lyrestudio.net/join#offer=abc" });
    expect(dispatchInvitationUrl(args)).toBe("ignored");
    expect(args.upsertDaemonFromOfferUrl).not.toHaveBeenCalled();
    expect(args.onRelayLanding).not.toHaveBeenCalled();
  });
});

describe("shared https invitation link", () => {
  it("sends the daemon and CLI root offer link to the chooser instead of enrolling", () => {
    const args = input({ url: "https://app.lyrestudio.net/#offer=c3ludGhldGlj" });
    expect(dispatchInvitationUrl(args)).toBe("landing");
    expect(args.onRelayLanding).toHaveBeenCalledExactlyOnceWith("offer=c3ludGhldGlj");
    expect(args.upsertDaemonFromOfferUrl).not.toHaveBeenCalled();
  });

  it("sends a shared link on an unknown path to the chooser", () => {
    const args = input({ url: "https://app.lyrestudio.net/some/old/path#invite=c3ludGhldGlj" });
    expect(dispatchInvitationUrl(args)).toBe("landing");
    expect(args.onRelayLanding).toHaveBeenCalledExactlyOnceWith("invite=c3ludGhldGlj");
    expect(args.upsertDaemonFromOfferUrl).not.toHaveBeenCalled();
  });

  it("leaves an https link without an invitation to its existing owner", () => {
    const args = input({ url: "https://app.lyrestudio.net/welcome" });
    expect(dispatchInvitationUrl(args)).toBe("ignored");
    expect(args.onRelayLanding).not.toHaveBeenCalled();
  });

  it("leaves a custom-scheme deep link to immediate enrollment", () => {
    const args = input({ url: "amble://pair#offer=c3ludGhldGlj" });
    expect(dispatchInvitationUrl(args)).toBe("offer");
    expect(args.onRelayLanding).not.toHaveBeenCalled();
  });
});

describe("desktop-forwarded offer link", () => {
  it("runs the existing owner enrollment and reports success", async () => {
    const args = input({ url: "amble://pair#offer=c3ludGhldGlj" });
    expect(dispatchInvitationUrl(args)).toBe("offer");
    await vi.waitFor(() => expect(args.onOfferSaved).toHaveBeenCalledOnce());
    expect(args.upsertDaemonFromOfferUrl).toHaveBeenCalledExactlyOnceWith(
      "amble://pair#offer=c3ludGhldGlj",
    );
  });

  it("does not report success after the listener retires", async () => {
    const args = input({ url: "amble://pair#offer=c3ludGhldGlj", isActive: () => false });
    dispatchInvitationUrl(args);
    await vi.waitFor(() => expect(args.upsertDaemonFromOfferUrl).toHaveBeenCalledOnce());
    expect(args.onOfferSaved).not.toHaveBeenCalled();
  });
});

describe("preview invitation link", () => {
  it("enrolls through the existing preview bridge", async () => {
    const enroll = vi.fn(async () => ({ connectionId: "app", label: "App" }));
    const url = clientPreviewInvitationLink(viewerInvitation);
    const args = input({ url, bridge: { enroll } as never });
    expect(dispatchInvitationUrl(args)).toBe("preview");
    await vi.waitFor(() => expect(args.onPreviewSaved).toHaveBeenCalledOnce());
    expect(enroll).toHaveBeenCalledExactlyOnceWith(viewerInvitation);
  });

  it("ignores unrelated URLs", () => {
    const args = input({ url: "amble://account/callback?code=abc" });
    expect(dispatchInvitationUrl(args)).toBe("ignored");
    expect(args.upsertDaemonFromOfferUrl).not.toHaveBeenCalled();
  });
});
