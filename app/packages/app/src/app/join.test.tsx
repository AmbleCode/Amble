/** @vitest-environment jsdom */
import React from "react";
import { i18n } from "@/i18n/i18next";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";

void i18n;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RelayLinkRoute from "@/app/join";
import { clientPreviewInvitationLink } from "@/features/mobile-viewer/client-preview/invitation";
import { RELAY_LINK_URL } from "@/features/pairing/invitation-link/relay-link";
import { ownerInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";
import { buildOpenProjectRoute } from "@/utils/host-routes";

const mocks = vi.hoisted(() => ({
  fragment: undefined as string | string[] | undefined,
  replace: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("expo-router", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useLocalSearchParams: () => ({ "#": mocks.fragment }),
  // `Redirect` is exercised through the router destination it publishes.
  Redirect: ({ href }: { href: string }) => {
    mocks.replace(href);
    return null;
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostMutations: () => ({
    upsertConnectionFromOfferUrl: mocks.upsert,
  }),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: React.PropsWithChildren<{ onPress(): void; disabled?: boolean }>) => (
    <button type="button" onClick={onPress} disabled={disabled}>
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
  mocks.upsert.mockResolvedValue({ serverId: "synthetic-host" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("relay link landing route", () => {
  it("continues in the browser by running the existing owner enrollment", async () => {
    mocks.fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
    const view = render(<RelayLinkRoute />);
    fireEvent.click(view.getByRole("button", { name: "Continue in browser" }));
    const webLink = `${RELAY_LINK_URL}#${mocks.fragment}`;
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledExactlyOnceWith(webLink));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(buildOpenProjectRoute()));
  });

  it("routes viewer invitations to the explicit preview accept screen", async () => {
    mocks.fragment = clientPreviewInvitationLink(viewerInvitation).split("#")[1];
    const view = render(<RelayLinkRoute />);
    fireEvent.click(view.getByRole("button", { name: "Continue in browser" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(`/preview#${mocks.fragment}`));
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("shows an honest failure when the host rejects a used or expired invitation", async () => {
    mocks.fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1];
    mocks.upsert.mockRejectedValueOnce(new Error("OWNER_INVITATION_DENIED"));
    const view = render(<RelayLinkRoute />);
    fireEvent.click(view.getByRole("button", { name: "Continue in browser" }));
    await waitFor(() =>
      expect(view.getByText(/^This invitation could not be accepted/)).toBeTruthy(),
    );
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
