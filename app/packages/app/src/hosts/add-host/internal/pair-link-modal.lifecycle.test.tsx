/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { PairLinkModal } from "./pair-link-modal";
let intake: unknown;
import { clientPreviewInvitationLink } from "@/features/mobile-viewer/client-preview/invitation";

const mocks = vi.hoisted(() => ({
  enroll: vi.fn(),
  upsert: vi.fn(),
  replace: vi.fn(),
  probe: vi.fn(),
  available: true,
}));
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
vi.mock("expo-router", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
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
    ref,
  }: {
    onChangeText: (value: string) => void;
    ref?: React.Ref<{ replaceText: (value: string) => void }>;
  }) => {
    const [value, setValue] = React.useState("");
    React.useImperativeHandle(ref, () => ({ replaceText: setValue }), []);
    const onChange = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => {
        setValue(event.target.value);
        onChangeText(event.target.value);
      },
      [onChangeText],
    );
    return <input aria-label="Invitation" value={value} onChange={onChange} />;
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
  mocks.available = true;
  mocks.enroll.mockResolvedValue({ connectionId: "app-only", label: "Test app" });
});
afterEach(cleanup);

function submit(link: string, onClose = vi.fn(), onSaved = vi.fn()) {
  const view = render(<PairLinkModal visible onClose={onClose} onSaved={onSaved} />);
  fireEvent.change(view.getByLabelText("Invitation"), { target: { value: link } });
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  return { view, onClose, onSaved };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}
const userLink = clientPreviewInvitationLink(invitation);
const ownerLink = `lyre://host#offer=${btoa(
  JSON.stringify({
    v: 2,
    serverId: "host",
    daemonPublicKeyB64: "key",
    relay: { endpoint: "relay.example:443", useTls: true },
  }),
)}`;
for (const kind of ["user", "owner"] as const) {
  for (const retirement of ["hidden", "unmounted"] as const) {
    for (const outcome of ["resolve", "reject"] as const) {
      it(`${kind} ${outcome} after ${retirement} does not mutate the retired flow`, async () => {
        const pending = deferred<unknown>();
        (kind === "user" ? mocks.enroll : mocks.upsert).mockReturnValueOnce(pending.promise);
        const { view, onClose, onSaved } = submit(kind === "user" ? userLink : ownerLink);
        if (retirement === "hidden")
          view.rerender(<PairLinkModal visible={false} onClose={onClose} onSaved={onSaved} />);
        else view.unmount();
        await act(async () => {
          if (outcome === "resolve") pending.resolve({ serverId: "host" });
          else pending.reject(new Error("retired secret"));
        });
        expect(onClose).not.toHaveBeenCalled();
        expect(onSaved).not.toHaveBeenCalled();
        expect(mocks.replace).not.toHaveBeenCalled();
        expect(mocks.probe).not.toHaveBeenCalled();
        expect(view.queryByText(/retired secret|PREVIEW_PAIRING_FAILED/)).toBeNull();
      });
    }
  }
}
it("retired finally cannot unlock a newer flight, which alone completes navigation", async () => {
  const first = deferred<unknown>();
  const second = deferred<unknown>();
  mocks.enroll.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { view, onClose, onSaved } = submit(userLink);
  view.rerender(<PairLinkModal visible={false} onClose={onClose} onSaved={onSaved} />);
  view.rerender(<PairLinkModal visible onClose={onClose} onSaved={onSaved} />);
  fireEvent.change(view.getByLabelText("Invitation"), { target: { value: userLink } });
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  await act(async () => first.reject(new Error("old failure")));
  expect(
    (view.getByRole("button", { name: "pairing.link.actions.pairing" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => second.resolve({}));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mocks.replace).toHaveBeenCalledTimes(1);
});
it("ignores a runtime pairing result acquired after the owner flow retires", async () => {
  const pending = deferred<unknown>();
  mocks.upsert.mockReturnValueOnce(pending.promise);
  const { view, onClose, onSaved } = submit(ownerLink);
  await waitFor(() => expect(mocks.upsert).toHaveBeenCalledOnce());
  view.unmount();
  await act(async () =>
    pending.resolve({ profile: { serverId: "host" }, serverId: "host", hostname: "Host" }),
  );
  expect(onSaved).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

it("starts only one enrollment when a submit handler is invoked twice in one turn", async () => {
  const pending = deferred<unknown>();
  mocks.enroll.mockReturnValueOnce(pending.promise);
  const view = render(<PairLinkModal visible onClose={vi.fn()} />);
  fireEvent.change(view.getByLabelText("Invitation"), { target: { value: userLink } });
  const button = view.getByRole("button", { name: "pairing.link.actions.pair" });
  act(() => {
    button.click();
    button.click();
  });
  expect(mocks.enroll).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve({}));
});
it("retired owner success preserves committed credentials and cannot close a newer flow", async () => {
  const old = deferred<unknown>();
  const current = deferred<unknown>();
  mocks.upsert.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  const { view, onClose, onSaved } = submit(ownerLink);
  view.rerender(<PairLinkModal visible={false} onClose={onClose} onSaved={onSaved} />);
  view.rerender(<PairLinkModal visible onClose={onClose} onSaved={onSaved} />);
  fireEvent.change(view.getByLabelText("Invitation"), { target: { value: ownerLink } });
  fireEvent.click(view.getByRole("button", { name: "pairing.link.actions.pair" }));
  await act(async () => old.resolve({ serverId: "old" }));
  expect(mocks.probe).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
  expect(
    (view.getByRole("button", { name: "pairing.link.actions.pairing" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  await act(async () =>
    current.resolve({ profile: { serverId: "host" }, serverId: "host", hostname: "Office" }),
  );
  expect(onSaved).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mocks.upsert).toHaveBeenCalledTimes(2);
});

it("declining host review retains the pairing draft without reporting a failure", async () => {
  mocks.upsert.mockRejectedValueOnce(new Error("PAIRING_CANCELLED"));
  const { view, onClose, onSaved } = submit(ownerLink);
  await waitFor(() => expect(mocks.upsert).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(
      (view.getByRole("button", { name: "pairing.link.actions.pair" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  expect((view.getByLabelText("Invitation") as HTMLInputElement).value).toBe(ownerLink);
  expect(view.queryByText("PAIRING_CANCELLED")).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});
