/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;
import { clientPreviewInvitationLink } from "../../mobile-viewer/client-preview/invitation";
import { ownerInvitationLink } from "../../remote-routes/remote-access/owner-invitation";
import { RelayLinkLandingScreen } from "./landing-screen";
import { RELAY_DESKTOP_DOWNLOAD_URL, RELAY_LINK_URL, RELAY_RELEASES_URL } from "./relay-link";

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    testID,
  }: React.PropsWithChildren<{ onPress(): void; disabled?: boolean; testID?: string }>) => (
    <button type="button" onClick={onPress} disabled={disabled} data-testid={testID}>
      {children}
    </button>
  ),
}));

const ownerInvitation = {
  kind: "amble-owner-v1" as const,
  code: "123456",
  permissions: ["workspace.read" as const, "workspace.write" as const],
  offer: {
    serverId: "synthetic-host",
    daemonPublicKeyB64: "synthetic-public-key",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  },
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

function renderLanding(
  fragment: string | string[] | undefined,
  overrides: Partial<Parameters<typeof RelayLinkLandingScreen>[0]> = {},
) {
  const onContinueInBrowser = vi.fn();
  const onOpenDesktop = vi.fn();
  const onOpenDownload = vi.fn();
  const onLeave = vi.fn();
  const view = render(
    <RelayLinkLandingScreen
      fragment={fragment}
      onContinueInBrowser={onContinueInBrowser}
      onOpenDesktop={onOpenDesktop}
      onOpenDownload={onOpenDownload}
      onLeave={onLeave}
      {...overrides}
    />,
  );
  return { view, onContinueInBrowser, onOpenDesktop, onOpenDownload, onLeave };
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("offers both the browser and the desktop path for a real invitation", () => {
  const fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
  const { view } = renderLanding(fragment);
  expect(view.getByTestId("relay-link-open-app")).toBeTruthy();
  expect(view.getByTestId("relay-link-continue-browser")).toBeTruthy();
});

it("keeps the download a follow-up rather than a third way to accept", () => {
  const fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
  const { view, onOpenDownload } = renderLanding(fragment);
  expect(view.queryByRole("button", { name: "Download Amble" })).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Get Amble" }));
  expect(view.getByRole("button", { name: "Download Amble" })).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Download Amble" }));
  expect(onOpenDownload).toHaveBeenCalledExactlyOnceWith(RELAY_DESKTOP_DOWNLOAD_URL);
  fireEvent.click(view.getByRole("button", { name: "All downloads and release notes" }));
  expect(onOpenDownload).toHaveBeenLastCalledWith(RELAY_RELEASES_URL);
});

it("keeps the invitation payload out of the page while the disclosure is open", () => {
  const fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
  const { view } = renderLanding(fragment);
  fireEvent.click(view.getByRole("button", { name: "Get Amble" }));
  expect(view.container.textContent).not.toContain(fragment!);
});

it("hands the browser path the https link with the same invitation", () => {
  const fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
  const { view, onContinueInBrowser } = renderLanding(fragment);
  fireEvent.click(view.getByRole("button", { name: "Continue in browser" }));
  expect(onContinueInBrowser).toHaveBeenCalledExactlyOnceWith(`${RELAY_LINK_URL}#${fragment}`);
});

it("opens the desktop app with the exact amble:// payload", () => {
  const fragment = clientPreviewInvitationLink(viewerInvitation).split("#")[1];
  const { view, onOpenDesktop } = renderLanding(fragment);
  fireEvent.click(view.getByRole("button", { name: "Open Amble" }));
  expect(onOpenDesktop).toHaveBeenCalledExactlyOnceWith(`amble://preview#${fragment}`);
});

it("recommends the download when the app is not detected, keeping the browser option", async () => {
  vi.useFakeTimers();
  const fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
  const { view, onOpenDownload } = renderLanding(fragment);
  fireEvent.click(view.getByRole("button", { name: "Open Amble" }));
  expect(view.getByText("Opening Amble…")).toBeTruthy();
  await act(async () => {
    vi.advanceTimersByTime(2000);
  });
  // A still-open "Open in Amble?" prompt looks the same as no app, so never claim it is missing.
  expect(view.getByText(/If Amble didn’t open/)).toBeTruthy();
  expect(view.queryByText(/installed on this/)).toBeNull();
  expect(view.getByRole("button", { name: "Continue in browser" })).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Get Amble" }));
  fireEvent.click(view.getByRole("button", { name: "Download Amble" }));
  expect(onOpenDownload).toHaveBeenCalledExactlyOnceWith(RELAY_DESKTOP_DOWNLOAD_URL);
  fireEvent.click(view.getByRole("button", { name: "All downloads and release notes" }));
  expect(onOpenDownload).toHaveBeenLastCalledWith(RELAY_RELEASES_URL);
});

it("shows an honest error for a missing or invalid invitation", () => {
  const missing = renderLanding(undefined);
  expect(missing.view.getByText(/^This invitation link is missing or invalid/)).toBeTruthy();
  expect(missing.view.queryByRole("button", { name: "Continue in browser" })).toBeNull();
  cleanup();
  const invalid = renderLanding(["invite=one", "invite=two"]);
  expect(invalid.view.getByText(/^This invitation link is missing or invalid/)).toBeTruthy();
  expect(invalid.view.queryByRole("button", { name: "Open Amble" })).toBeNull();
});

it("does not offer enrollment for an expired team invitation", async () => {
  const { teamInvitationLink } = await import("../../mobile-viewer/client-preview/team-invitation");
  const fragment = teamInvitationLink({
    code: "synthetic-team-code",
    teamId: "synthetic-team",
    expiresAt: Date.now() - 1000,
    offer: {
      serverId: "synthetic-host",
      daemonPublicKeyB64: "synthetic-public-key",
      relayEndpoint: "relay.example:443",
      relayUseTls: true,
    },
  }).split("#")[1];
  const { view } = renderLanding(fragment);
  expect(view.getByText(/^This team invitation has expired/)).toBeTruthy();
  expect(view.queryByRole("button", { name: "Continue in browser" })).toBeNull();
  expect(view.queryByRole("button", { name: "Open Amble" })).toBeNull();
});

it("offers the Amble app instead of the desktop installer on a phone", () => {
  const original = window.navigator.userAgent;
  Object.defineProperty(window.navigator, "userAgent", {
    value:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
    configurable: true,
  });
  try {
    const fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
    const { view } = renderLanding(fragment);
    expect(view.getByRole("button", { name: "Open Amble" })).toBeTruthy();
    expect(view.queryByRole("button", { name: "Get Amble" })).toBeNull();
    expect(view.queryByRole("button", { name: "Download Amble" })).toBeNull();
    expect(view.getByRole("button", { name: "Continue in browser" })).toBeTruthy();
  } finally {
    Object.defineProperty(window.navigator, "userAgent", { value: original, configurable: true });
  }
});

it("never renders the invitation payload as page text", () => {
  const fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1]!;
  const { view } = renderLanding(fragment);
  expect(view.container.textContent).not.toContain(fragment);
  expect(view.container.textContent).not.toContain(ownerInvitation.code);
  expect(view.container.textContent).not.toContain(ownerInvitation.offer.daemonPublicKeyB64);
});
