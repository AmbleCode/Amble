/** @vitest-environment jsdom */
import React, { StrictMode } from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;
import PreviewInvitationRoute from "@/app/preview";
import { handleBackgroundPreviewInvitation } from "./index";
import { clientPreviewInvitationLink } from "../../mobile-viewer/client-preview/invitation";
import { teamInvitationLink } from "../../mobile-viewer/client-preview/team-invitation";
import { PreviewEnrollmentFailure } from "../../mobile-viewer/client-preview/enrollment-diagnostic";

const mocks = vi.hoisted(() => ({
  fragment: undefined as string | string[] | undefined,
  platform: "web",
  enroll: vi.fn(),
  replace: vi.fn(),
  getBridge: vi.fn(),
}));
vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native")>();
  return {
    ...actual,
    Platform: {
      ...actual.Platform,
      get OS() {
        return mocks.platform;
      },
    },
  };
});
vi.mock("expo-router", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useLocalSearchParams: () => ({ "#": mocks.fragment }),
}));
vi.mock("@/features/mobile-viewer/client-preview", async () => ({
  ...(await import("../../mobile-viewer/client-preview/invitation")),
  ...(await import("../../mobile-viewer/client-preview/enrollment-diagnostic")),
  ...(await import("../../mobile-viewer/client-preview/phone-v1")),
  getClientPreviewBridge: mocks.getBridge,
}));
// The feature barrel also exports the developer accept screen, which reaches the
// host runtime. This suite exercises the preview screen, so the runtime is stubbed
// rather than loaded.
vi.mock("@/runtime/host-runtime", () => ({
  useHostMutations: () => ({ enrollDeveloperInvitation: vi.fn() }),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: React.PropsWithChildren<{
    onPress(): void;
    disabled?: boolean;
  }>) => (
    <button type="button" onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));

function invitation(code = "synthetic-first-code") {
  return {
    code,
    offer: {
      version: 2 as const,
      serverId: "synthetic-host",
      daemonPublicKeyB64: "synthetic-public-key",
      direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
    },
  };
}
function setInvitation(code?: string) {
  mocks.fragment = clientPreviewInvitationLink(invitation(code)).split("#")[1];
}
function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.resetAllMocks();
  mocks.platform = "web";
  setInvitation();
  mocks.getBridge.mockImplementation(() => ({ enroll: mocks.enroll }));
  mocks.enroll.mockResolvedValue({ connectionId: "synthetic-app", label: "Synthetic app" });
});
afterEach(cleanup);

it("gives the explicit web route exclusive ownership beside the real global-link handler", async () => {
  const url = `http://localhost:8081/preview#${mocks.fragment}`;
  const backgroundInput = { url, native: false, bridge: { enroll: mocks.enroll } };
  expect(await handleBackgroundPreviewInvitation(backgroundInput)).toBe(false);
  const view = render(<PreviewInvitationRoute />);
  expect(await handleBackgroundPreviewInvitation(backgroundInput)).toBe(false);
  expect(mocks.enroll).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/viewer"));
  expect(await handleBackgroundPreviewInvitation(backgroundInput)).toBe(false);
  expect(mocks.enroll).toHaveBeenCalledExactlyOnceWith(invitation());
});

it.each(["ios", "android"])(
  "keeps a %s invitation until explicit acceptance and enrolls once",
  async (platform) => {
    mocks.platform = platform;
    const view = render(<PreviewInvitationRoute />);
    expect(mocks.enroll).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/viewer"));
    expect(mocks.enroll).toHaveBeenCalledExactlyOnceWith(invitation());
  },
);

it("preserves the legacy background consumer on other web destinations and excludes native", async () => {
  const bridge = mocks.getBridge();
  const url = `https://example.test/#${mocks.fragment}`;
  expect(await handleBackgroundPreviewInvitation({ url, native: true, bridge })).toBe(false);
  expect(mocks.enroll).not.toHaveBeenCalled();
  expect(await handleBackgroundPreviewInvitation({ url, native: false, bridge })).toBe(true);
  expect(mocks.enroll).toHaveBeenCalledExactlyOnceWith(invitation());
});

it("retains an unopened invitation through StrictMode startup and requires explicit acceptance", async () => {
  const result = pending<{ connectionId: string; label: string }>();
  mocks.enroll.mockReturnValue(result.promise);
  const view = render(
    <StrictMode>
      <PreviewInvitationRoute />
    </StrictMode>,
  );
  expect(mocks.getBridge).not.toHaveBeenCalled();
  expect(mocks.enroll).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
  const accept = view.getByRole("button", { name: "Accept app invitation" });
  fireEvent.click(accept);
  fireEvent.click(accept);
  view.rerender(
    <StrictMode>
      <PreviewInvitationRoute />
    </StrictMode>,
  );
  expect(mocks.enroll).toHaveBeenCalledTimes(1);
  expect(mocks.enroll).toHaveBeenCalledWith(invitation());
  expect(view.getByText("Accepting invitation…")).toBeTruthy();
  expect(mocks.replace).not.toHaveBeenCalled();
  await act(async () => result.resolve({ connectionId: "synthetic-app", label: "Synthetic app" }));
  expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/viewer");
  expect(view.container.textContent).not.toContain(invitation().code);
  expect(view.container.textContent).not.toContain(invitation().offer.daemonPublicKeyB64);
});

it.each([
  { fragment: undefined },
  { fragment: "invite=invalid" },
  { fragment: ["invite=one", "invite=two"] },
  { fragment: "offer=invalid" },
])("keeps malformed or missing invitation visible without bridge calls", ({ fragment }) => {
  mocks.fragment = fragment;
  const view = render(<PreviewInvitationRoute />);
  expect(view.getByText(/^This invitation is missing or invalid/)).toBeTruthy();
  expect(view.queryByRole("button", { name: "Accept app invitation" })).toBeNull();
  expect(mocks.getBridge).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("allows explicit retry only when the bridge was unavailable and no enrollment was sent", async () => {
  mocks.getBridge.mockReturnValueOnce(undefined);
  const view = render(<PreviewInvitationRoute />);
  fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
  expect(view.getByText(/^This version of Amble can't save app access/)).toBeTruthy();
  expect(mocks.enroll).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/viewer"));
  expect(mocks.enroll).toHaveBeenCalledExactlyOnceWith(invitation());
});

it("contains native bridge construction failures before any enrollment", () => {
  mocks.getBridge.mockImplementationOnce(() => {
    throw new Error("private native detail");
  });
  const view = render(<PreviewInvitationRoute />);
  fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
  expect(view.getByText(/^This version of Amble can't save app access/)).toBeTruthy();
  expect(view.container.textContent).not.toContain("private native detail");
  expect(mocks.enroll).not.toHaveBeenCalled();
});

it("shows uncertain acceptance without leaking errors or replaying a possibly consumed code", async () => {
  mocks.enroll.mockRejectedValue(
    new Error(`private ${invitation().code} ${invitation().offer.daemonPublicKeyB64}`),
  );
  const view = render(<PreviewInvitationRoute />);
  fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
  expect(await view.findByText(/^Acceptance could not be confirmed/)).toBeTruthy();
  expect(view.getByText(/Diagnostic: PREVIEW_PAIRING_FAILED at unknown/)).toBeTruthy();
  expect(view.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(view.queryByRole("button", { name: "Accept app invitation" })).toBeNull();
  expect(mocks.replace).not.toHaveBeenCalled();
  expect(view.container.textContent).not.toContain(invitation().code);
  expect(view.container.textContent).not.toContain(invitation().offer.daemonPublicKeyB64);
  view.rerender(<PreviewInvitationRoute />);
  expect(mocks.enroll).toHaveBeenCalledTimes(1);
  fireEvent.click(view.getByRole("button", { name: "Check saved apps" }));
  expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/viewer");
});

it("shows only the fixed enrollment stage and code when the native bridge provides them", async () => {
  mocks.enroll.mockRejectedValue(
    new PreviewEnrollmentFailure("transport-open", "PREVIEW_CONNECTION_TIMEOUT"),
  );
  const view = render(<PreviewInvitationRoute />);
  fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
  expect(
    await view.findByText(/Diagnostic: PREVIEW_CONNECTION_TIMEOUT at transport-open/),
  ).toBeTruthy();
  expect(view.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(mocks.enroll).toHaveBeenCalledTimes(1);
});

it.each(["resolve", "reject"] as const)(
  "ignores a stale invitation's late %s after replacement",
  async (outcome) => {
    const result = pending<{ connectionId: string; label: string }>();
    mocks.enroll.mockReturnValueOnce(result.promise);
    const view = render(<PreviewInvitationRoute />);
    fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
    setInvitation("synthetic-replacement-code");
    view.rerender(<PreviewInvitationRoute />);
    await act(async () => {
      if (outcome === "resolve") result.resolve({ connectionId: "old-app", label: "Old app" });
      else result.reject(new Error("private old error"));
    });
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(view.queryByText(/^Acceptance could not be confirmed/)).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
    await waitFor(() => expect(mocks.enroll).toHaveBeenCalledTimes(2));
    expect(mocks.enroll).toHaveBeenLastCalledWith(invitation("synthetic-replacement-code"));
  },
);

it("does not navigate after an accepted operation outlives its route", async () => {
  const result = pending<{ connectionId: string; label: string }>();
  mocks.enroll.mockReturnValueOnce(result.promise);
  const view = render(<PreviewInvitationRoute />);
  fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
  view.unmount();
  await act(async () => result.resolve({ connectionId: "saved-app", label: "Saved app" }));
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("accepts a team link through enrollTeam and never routes it to single-user enroll", async () => {
  const teamOffer = {
    serverId: "synthetic-host",
    daemonPublicKeyB64: "synthetic-public-key",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  };
  const link = teamInvitationLink({
    code: "synthetic-team-code",
    teamId: "synthetic-team",
    expiresAt: Date.now() + 3_600_000,
    offer: teamOffer,
  });
  mocks.fragment = link.split("#")[1];
  const enrollTeam = vi.fn(async () => ({
    connections: [{ connectionId: "team-app", label: "Team app" }],
  }));
  mocks.getBridge.mockImplementation(() => ({ enroll: mocks.enroll, enrollTeam }));
  const view = render(<PreviewInvitationRoute />);
  expect(view.getByText("Team invitation")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/viewer"));
  expect(enrollTeam).toHaveBeenCalledExactlyOnceWith({
    code: "synthetic-team-code",
    offer: teamOffer,
  });
  expect(mocks.enroll).not.toHaveBeenCalled();
});

it("leaves an unaccepted invitation without enrollment or an onboarding completion write", () => {
  const view = render(<PreviewInvitationRoute />);
  fireEvent.click(view.getByRole("button", { name: "Leave invitation" }));
  expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/welcome?manage=1");
  fireEvent.click(view.getByRole("button", { name: "Accept app invitation" }));
  expect(mocks.enroll).not.toHaveBeenCalled();
});
