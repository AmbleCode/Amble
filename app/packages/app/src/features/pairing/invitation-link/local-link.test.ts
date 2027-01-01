import { describe, expect, it, vi } from "vitest";
import {
  ownerInvitationLink,
  ownerLanInvitationLink,
  parseOwnerLanInvitationLink,
} from "@/features/remote-routes/remote-access/owner-invitation";
import { isOwnerPairingLink } from "@/features/mobile-viewer/client-preview/pair-link-intake";
import { openPairScan } from "@/hosts/add-host/internal/pair-scan-model";
import { dispatchInvitationUrl } from "./dispatch";
import { isLocalPairingLink } from "./local-link";
import { redirectSystemPath } from "./native-intent";
import { shareableInvitationLink } from "./relay-link";
import { classifyScan } from "./scan-route";

vi.mock("./screen", () => ({ handleBackgroundPreviewInvitation: vi.fn(async () => false) }));
vi.mock("expo-router", () => ({ useRouter: () => ({}) }));
vi.mock("@/features/mobile-viewer/client-preview", () => ({}));

const offer = {
  kind: "amble-owner-lan-v1",
  serverId: "desk",
  daemonPublicKeyB64: `${"A".repeat(43)}=`,
  endpoint: { address: "192.168.1.20", port: 6792 },
};
const link = ownerLanInvitationLink({
  kind: "amble-owner-lan-enrollment-v1",
  offer,
  code: "123456",
  permissions: ["daemon.manage"],
});

describe("the local QR is read everywhere a phone can meet it", () => {
  it("encodes exactly the invitation link, not a web address", () => {
    expect(shareableInvitationLink(ownerInvitationLink(link))).toBe(link);
    expect(parseOwnerLanInvitationLink(link).offer.endpoint).toEqual(offer.endpoint);
  });

  it.each([link, link.replace("lyre://", "amble://"), `  ${link}\n`])(
    "is an owner link for the in-app scanner: %#",
    (scanned) => {
      expect(classifyScan(scanned).kind).toBe("owner");
    },
  );

  it("starts pairing from the Add connection scanner", async () => {
    const importConnectionLink = vi.fn(async () => ({
      status: "connected" as const,
      serverId: "desk",
    }));
    const onConnected = vi.fn();
    openPairScan({ importConnectionLink, onConnected }).scan(link);
    await vi.waitFor(() => expect(onConnected).toHaveBeenCalledWith("desk"));
    expect(importConnectionLink).toHaveBeenCalledWith(link);
  });

  it("opens the app, not a missing page, from the phone camera", () => {
    expect(redirectSystemPath({ path: link, initial: true })).toBe("/");
    expect(isOwnerPairingLink(link)).toBe(true);
  });

  it("pairs a forwarded link instead of treating its #invite= as a shared app", () => {
    const upsertDaemonFromOfferUrl = vi.fn(async () => ({ serverId: "desk" }));
    const outcome = dispatchInvitationUrl({
      url: link,
      native: true,
      bridge: undefined,
      upsertDaemonFromOfferUrl,
      isActive: () => true,
      onPreviewSaved: vi.fn(),
      onOfferSaved: vi.fn(),
      onRelayLanding: vi.fn(),
    });
    expect(outcome).toBe("offer");
    expect(upsertDaemonFromOfferUrl).toHaveBeenCalledWith(link);
  });

  it("leaves shared-app invitations alone", () => {
    expect(isLocalPairingLink("lyre://preview#invite=abc")).toBe(false);
    expect(classifyScan("lyre://owner-lan#pin=abc").kind).toBe("unrecognized");
  });
});
