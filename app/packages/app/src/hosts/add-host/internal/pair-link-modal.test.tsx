/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { PairLinkModal } from "./pair-link-modal";
let intake: unknown;
import { WORKSPACE_SHARE_LINK_PREFIX } from "@getpaseo/protocol/workspace-share";
import { clientPreviewInvitationLink } from "@/features/mobile-viewer/client-preview/invitation";

const mocks = vi.hoisted(() => ({
  enroll: vi.fn(),
  upsert: vi.fn(),
  enrollDeveloper: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  probe: vi.fn(),
  available: true,
  platform: "web",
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
const pairing = vi.hoisted(() => ({
  begin: (upsert: (link: string, password?: string) => Promise<unknown>) => () => ({
    submit: async (link: string, password?: string) => {
      try {
        return { status: "connected", ...((await upsert(link, password)) as object) };
      } catch (error) {
        if (error instanceof Error && error.message === "PAIRING_CANCELLED")
          return { status: "cancelled" };
        throw error;
      }
    },
  }),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ replace: mocks.replace, push: mocks.push }) }));
vi.mock("@/features/mobile-viewer/client-preview", async () => ({
  ...(await import("@/features/mobile-viewer/client-preview/invitation")),
  ...(await import("@/features/mobile-viewer/client-preview/phone-v1")),
  // Resolved lazily: the real intake imports this mocked barrel, so it cannot be loaded here.
  usePairLinkIntake: (options: unknown) =>
    (intake as { usePairLinkIntake(options: unknown): unknown }).usePairLinkIntake(options),
  getClientPreviewBridge: () => (mocks.available ? { enroll: mocks.enroll } : undefined),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostMutations: () => ({ beginLinkPairing: pairing.begin(mocks.upsert) }),
}));
vi.mock("@/utils/test-daemon-connection", () => ({
  getConnectionHelloRejection: (error: unknown) =>
    error instanceof Error && error.message === "password required"
      ? { reason: "password_required", message: "password required" }
      : null,
}));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: React.PropsWithChildren<{ onPress: () => void; disabled: boolean }>) => (
    <button type="button" onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));
vi.mock("@/components/ui/form-field", () => ({
  Field: ({ children, error }: React.PropsWithChildren<{ error?: string | null }>) => (
    <div>
      {children}
      {error ? <div>{error}</div> : null}
    </div>
  ),
  FormTextInput: ({
    onChangeText,
    initialValue,
    accessibilityLabel,
    resetKey,
  }: {
    onChangeText: (value: string) => void;
    initialValue?: string;
    accessibilityLabel?: string;
    resetKey?: string;
  }) => {
    const onChange = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => onChangeText(event.target.value),
      [onChangeText],
    );
    return (
      <input
        key={resetKey}
        defaultValue={initialValue}
        aria-label={accessibilityLabel === "pairing.hostPassword.label" ? "Password" : "Invitation"}
        onChange={onChange}
      />
    );
  },
}));

const invitation = {
  code: "test-only-invitation",
  offer: {
    serverId: "test-host",
    daemonPublicKeyB64: "test-key",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  },
};
beforeAll(async () => {
  intake = await import("@/features/mobile-viewer/client-preview/pair-link-intake");
});
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
  mocks.enrollDeveloper.mockResolvedValue({ serverId: "test-host" });
  mocks.available = true;
  mocks.platform = "web";
  mocks.enroll.mockResolvedValue({ connectionId: "app-only", label: "Test app" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

async function phoneModal(flag: string | undefined) {
  vi.stubEnv("EXPO_PUBLIC_AMBLE_QA_PHONE_PREVIEW", flag);
  vi.resetModules();
  // Re-evaluate the real import-time rollback flag; resetModules retains mock exports.
  vi.doMock("@/features/mobile-viewer/client-preview", async () => ({
    ...(await import("@/features/mobile-viewer/client-preview/invitation")),
    ...(await import("@/features/mobile-viewer/client-preview/phone-v1")),
    // Resolved lazily: the real intake imports this mocked barrel, so it cannot be loaded here.
    usePairLinkIntake: (options: unknown) =>
      (intake as { usePairLinkIntake(options: unknown): unknown }).usePairLinkIntake(options),
    getClientPreviewBridge: () => (mocks.available ? { enroll: mocks.enroll } : undefined),
  }));
  intake = await import("@/features/mobile-viewer/client-preview/pair-link-intake");
  return (await import("./pair-link-modal")).PairLinkModal;
}

function submit(link: string, onClose = vi.fn(), onSaved = vi.fn(), Modal = PairLinkModal) {
  const view = render(<Modal visible onClose={onClose} onSaved={onSaved} />);
  fireEvent.change(view.getByLabelText("Invitation"), { target: { value: link } });
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  return { view, onClose, onSaved };
}

it("enrolls a user link as app-only and opens the app list without adding a host", async () => {
  const { onClose, onSaved } = submit(clientPreviewInvitationLink(invitation));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/viewer"));
  expect(mocks.enroll).toHaveBeenCalledWith(invitation);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onSaved).not.toHaveBeenCalled();
  expect(mocks.upsert).not.toHaveBeenCalled();
  expect(mocks.probe).not.toHaveBeenCalled();
});

it.each(["android", "ios"])("retains explicit phone-preview rollback on %s", async (platform) => {
  mocks.platform = platform;
  const PhoneModal = await phoneModal("0");
  const { view, onClose, onSaved } = submit(
    clientPreviewInvitationLink(invitation),
    undefined,
    undefined,
    PhoneModal,
  );
  expect(view.getByText(/incomplete in this phone release/i)).toBeTruthy();
  expect(mocks.enroll).not.toHaveBeenCalled();
  expect(mocks.upsert).not.toHaveBeenCalled();
  expect(mocks.probe).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

it.each(["android", "ios"])(
  "enrolls default-enabled phone preview as app-only on %s",
  async (platform) => {
    mocks.platform = platform;
    const PhoneModal = await phoneModal(undefined);
    const { onClose, onSaved } = submit(
      clientPreviewInvitationLink(invitation),
      undefined,
      undefined,
      PhoneModal,
    );
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/viewer"));
    expect(mocks.enroll).toHaveBeenCalledWith(invitation);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.probe).not.toHaveBeenCalled();
  },
);

it("keeps enrollment failures visible and permits retry without exposing the invitation", async () => {
  mocks.enroll.mockRejectedValueOnce(new Error(invitation.code));
  const { view, onClose } = submit(clientPreviewInvitationLink(invitation));
  expect(await view.findByText(/PREVIEW_PAIRING_FAILED/)).toBeTruthy();
  expect(view.queryByText(invitation.code)).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

it("rejects malformed user links without falling through to host pairing", async () => {
  const { view } = submit("lyre://preview#invite=invalid");
  expect(await view.findByText(/PREVIEW_PAIRING_FAILED/)).toBeTruthy();
  expect(mocks.enroll).not.toHaveBeenCalled();
  expect(mocks.upsert).not.toHaveBeenCalled();
});

const developerInvitation = {
  kind: "amble-developer-v1" as const,
  code: "test-only-developer-code",
  projectIds: ["prj_1"],
  offer: invitation.offer,
};

// Amble has no Developer role (owner decision, 2026-11-08): a developer link is recognized and
// refused with a fixed diagnostic. It never reaches owner pairing, never enrolls, never navigates.
const developerRefusal = /DEVELOPER_ACCESS_DENIED/;
const developerLinks: Array<[string, () => string]> = [
  [
    "a pasted deep link",
    () => `lyre://pair#developer=${btoa(JSON.stringify(developerInvitation))}`,
  ],
  ["a shared https link", () => "https://app.lyrestudio.net/join#developer=abc"],
  ["a malformed payload", () => "lyre://pair#developer=not-a-valid-payload"],
];
for (const [name, link] of developerLinks) {
  it(`refuses ${name} without enrolling, pairing or echoing the code`, async () => {
    const { view, onClose, onSaved } = submit(link());
    expect(await view.findByText(developerRefusal)).toBeTruthy();
    expect(view.queryByText(developerInvitation.code)).toBeNull();
    expect(mocks.enrollDeveloper).not.toHaveBeenCalled();
    expect(mocks.enroll).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });
}

it("lets a developer fragment inside an owner offer take the owner path only", async () => {
  const link = `lyre://host#offer=${btoa(
    JSON.stringify({
      v: 2,
      serverId: "host",
      daemonPublicKeyB64: "key",
      relay: { endpoint: "relay.example:443", useTls: true },
    }),
  )}&x#developer=1`;
  mocks.upsert.mockResolvedValueOnce({
    profile: { serverId: "host" },
    serverId: "host",
    hostname: "H",
  });
  const { onSaved } = submit(link);
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(mocks.enrollDeveloper).not.toHaveBeenCalled();
});

it("explains when this client cannot enroll app invitations", async () => {
  mocks.available = false;
  const { view } = submit(clientPreviewInvitationLink(invitation));
  expect(await view.findByText(/PREVIEW_CLIENT_UNAVAILABLE/)).toBeTruthy();
  expect(mocks.upsert).not.toHaveBeenCalled();
});

it("retains the existing connection flow for host offers", async () => {
  const offer = {
    v: 2,
    serverId: "host",
    daemonPublicKeyB64: "key",
    relay: { endpoint: "relay.example:443", useTls: true },
  };
  const link = `lyre://host#offer=${btoa(JSON.stringify(offer))}`;
  const profile = { serverId: "host" };
  mocks.upsert.mockResolvedValue({ profile, serverId: "host", hostname: "Office" });
  const { onSaved } = submit(link);
  await waitFor(() =>
    expect(onSaved).toHaveBeenCalledWith({
      profile,
      serverId: "host",
      hostname: "Office",
      isNewHost: true,
    }),
  );
  expect(mocks.upsert).toHaveBeenCalledWith(link, undefined);
  expect(mocks.enroll).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

for (const link of ["relay://relay.example/connect", "https://lyre.example/#connect=offer"]) {
  it(`passes the upstream connection format to the runtime: ${link}`, async () => {
    mocks.upsert.mockResolvedValueOnce({
      profile: { serverId: "host" },
      serverId: "host",
      hostname: "Office",
    });
    const { onClose } = submit(link);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(mocks.upsert).toHaveBeenCalledWith(link, undefined);
    expect(mocks.enroll).not.toHaveBeenCalled();
  });
}

it("retries password challenges and clears credentials when the target changes", async () => {
  const offer = (serverId: string) =>
    `lyre://host#offer=${btoa(
      JSON.stringify({
        v: 2,
        serverId,
        daemonPublicKeyB64: "key",
        relay: { endpoint: "relay.example:443", useTls: true },
      }),
    )}`;
  const first = offer("first");
  const second = offer("second");
  mocks.upsert.mockRejectedValue(new Error("password required"));
  const { view, onClose } = submit(first);
  fireEvent.change(await view.findByLabelText("Password"), {
    target: { value: "first-host-password" },
  });
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  await waitFor(() => expect(mocks.upsert).toHaveBeenCalledWith(first, "first-host-password"));
  await waitFor(() =>
    expect(
      (view.getByRole("button", { name: "pairing.link.actions.pair" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.change(view.getByLabelText("Invitation"), { target: { value: second } });
  expect(view.queryByLabelText("Password")).toBeNull();
  mocks.upsert.mockResolvedValueOnce({
    profile: { serverId: "second" },
    serverId: "second",
    hostname: "Second",
  });
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(mocks.upsert).toHaveBeenLastCalledWith(second, undefined);
});

const passwordRequiredFor = (link: string, run: ReturnType<typeof vi.fn>) =>
  ({ link, pairing: { submit: run } }) as never;

it("accepts an initial password-required link", async () => {
  const onClose = vi.fn();
  const link = "https://lyre.example/#connect=offer";
  const submitSpy = vi.fn().mockResolvedValue({
    status: "connected",
    profile: { serverId: "host" },
    serverId: "host",
    hostname: "Host",
  });
  const view = render(
    <PairLinkModal
      visible
      passwordRequired={passwordRequiredFor(link, submitSpy)}
      onClose={onClose}
    />,
  );
  fireEvent.change(view.getByLabelText("Password"), { target: { value: "host-password" } });
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(submitSpy).toHaveBeenCalledWith(link, "host-password");
});

it("hands a pasted shared-chat link to the join dialog and keeps the flow open", () => {
  const link = WORKSPACE_SHARE_LINK_PREFIX + "v=1";
  const onClose = vi.fn();
  const onSharedChatLink = vi.fn();
  const view = render(
    <PairLinkModal visible onClose={onClose} onSharedChatLink={onSharedChatLink} />,
  );
  fireEvent.change(view.getByLabelText("Invitation"), { target: { value: link } });
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  expect(onSharedChatLink).toHaveBeenCalledExactlyOnceWith(link);
  expect(onClose).not.toHaveBeenCalled();
  expect(mocks.push).not.toHaveBeenCalled();
  expect(mocks.upsert).not.toHaveBeenCalled();
});

it("still opens the Shared page for a shared-chat link when no dialog is offered", () => {
  const { onClose } = submit(WORKSPACE_SHARE_LINK_PREFIX + "v=1");
  expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/viewer?join=1");
  expect(onClose).toHaveBeenCalledOnce();
  expect(mocks.upsert).not.toHaveBeenCalled();
});

it("offers no saved shared chats entry: they live in Settings > This device", () => {
  const view = render(<PairLinkModal visible onClose={vi.fn()} />);
  expect(view.queryByTestId("pair-link-shared-chats")).toBeNull();
  expect(view.queryByText("sharedChat.saved")).toBeNull();
  expect(mocks.push).not.toHaveBeenCalled();
});
