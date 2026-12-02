/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotFoundRoute from "@/app/+not-found";
import { clientPreviewInvitationLink } from "@/features/mobile-viewer/client-preview/invitation";
import { ownerInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";

const mocks = vi.hoisted(() => ({
  fragment: undefined as string | string[] | undefined,
  replace: vi.fn(),
}));

vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: unknown }) => (
    <div data-testid="redirect" data-href={String(href)} />
  ),
  useRouter: () => ({ replace: mocks.replace }),
  useLocalSearchParams: () => ({ "#": mocks.fragment }),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: React.PropsWithChildren<{ onPress(): void }>) => (
    <button type="button" onClick={onPress}>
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

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.resetAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("unmatched route", () => {
  it("sends a shared invitation link that reached an unknown path to the chooser", () => {
    mocks.fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
    const view = render(<NotFoundRoute />);
    expect(view.getByTestId("redirect").dataset.href).toBe(`/join#${mocks.fragment}`);
  });

  it("sends an app invitation on an unknown path to the chooser as well", () => {
    mocks.fragment = clientPreviewInvitationLink(viewerInvitation).split("#")[1];
    const view = render(<NotFoundRoute />);
    expect(view.getByTestId("redirect").dataset.href).toBe(`/join#${mocks.fragment}`);
  });

  it("offers a way back into the app for a path that is not an invitation", () => {
    mocks.fragment = undefined;
    const view = render(<NotFoundRoute />);
    expect(view.queryByTestId("redirect")).toBeNull();
    expect(view.getByTestId("not-found-screen")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Go to Amble" }));
    expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/welcome");
  });

  it("does not forward a fragment that is not a valid invitation", () => {
    mocks.fragment = "invite=not-base64";
    const view = render(<NotFoundRoute />);
    expect(view.queryByTestId("redirect")).toBeNull();
    expect(view.getByTestId("not-found-screen")).toBeTruthy();
  });

  it("never renders the invitation payload on the unmatched route", () => {
    mocks.fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1]!;
    const view = render(<NotFoundRoute />);
    expect(view.container.textContent).not.toContain(mocks.fragment as string);
    expect(view.container.textContent).not.toContain(ownerInvitation.offer.daemonPublicKeyB64);
  });
});
