/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DesktopInvitationLinkListener } from "./desktop-listener";

const fixture = vi.hoisted(() => ({
  pending: null as string | null,
  send: null as null | ((payload: { url: string }) => void),
  unlisten: vi.fn(),
  replace: vi.fn(),
  importLink: vi.fn(async () => ({ status: "connected", serverId: "computer" })),
  showMessage: vi.fn(),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ replace: fixture.replace }) }));
vi.mock("@/constants/platform", () => ({ isNative: false }));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ invitationLink: { ready: async () => fixture.pending } }),
}));
vi.mock("@/desktop/electron/events", () => ({
  listenToDesktopEvent: async (_name: string, handler: (payload: { url: string }) => void) => {
    fixture.send = handler;
    return fixture.unlisten;
  },
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => undefined,
}));
vi.mock("./screen", () => ({ handleBackgroundPreviewInvitation: vi.fn(async () => false) }));
vi.mock("./relay-link", () => ({
  RELAY_LINK_PATH: "/join",
  relayWebFragment: () => null,
  relayLandingHref: (fragment: string) => `/join#${fragment}`,
}));
vi.mock("@/runtime/host-confirmation", () => ({ isHostLinkCancelled: () => false }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ importConnectionLink: fixture.importLink }),
}));
vi.mock("@/utils/host-routes", () => ({ buildOpenProjectRoute: () => "/open-project" }));
vi.mock("@/utils/show-message", () => ({ showMessage: fixture.showMessage }));
vi.mock("@/utils/pairing-error", () => ({
  pairingErrorMessage: (error: Error) => `explained ${error.message}`,
}));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));

beforeEach(() => {
  fixture.pending = null;
  fixture.send = null;
  vi.clearAllMocks();
});
afterEach(cleanup);

it("pairs from a link that opened the desktop app and from one clicked while it runs", async () => {
  fixture.pending = "amble://pair#offer=cold";
  const view = render(<DesktopInvitationLinkListener />);
  await waitFor(() => expect(fixture.replace).toHaveBeenCalledWith("/open-project"));
  expect(fixture.importLink).toHaveBeenCalledWith("amble://pair#offer=cold", "openProject");
  fixture.send!({ url: "lyre://pair#offer=warm" });
  expect(fixture.importLink).toHaveBeenLastCalledWith("lyre://pair#offer=warm", "openProject");
  view.unmount();
  expect(fixture.unlisten).toHaveBeenCalled();
  fixture.send!({ url: "lyre://pair#offer=late" });
  expect(fixture.importLink).toHaveBeenCalledTimes(2);
});

it("takes a team invitation to the page where it is accepted", async () => {
  fixture.pending = "amble://preview#teaminvite=abc";
  render(<DesktopInvitationLinkListener />);
  await waitFor(() => expect(fixture.replace).toHaveBeenCalledWith("/join#teaminvite=abc"));
  expect(fixture.importLink).not.toHaveBeenCalled();
});

it("says why a link that opened the desktop app did not pair", async () => {
  fixture.pending = "lyre://pair#offer=used";
  fixture.importLink.mockRejectedValueOnce(new Error("OWNER_INVITATION_DENIED"));
  render(<DesktopInvitationLinkListener />);
  await waitFor(() =>
    expect(fixture.showMessage).toHaveBeenCalledWith(
      "pairing.link.alert.failedTitle",
      "explained OWNER_INVITATION_DENIED",
    ),
  );
  expect(fixture.replace).not.toHaveBeenCalled();
});
