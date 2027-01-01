/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, within } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NearbySearchModal } from "./nearby-search-modal";

const platform = vi.hoisted(() => ({ native: true }));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  get isNative() {
    return platform.native;
  },
}));

const fixture = vi.hoisted(() => ({
  search: vi.fn(),
  stop: vi.fn(),
  subscribe: vi.fn(),
  request: vi.fn(),
  verify: vi.fn(),
  enroll: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/features/pairing/pair-device", async () => ({
  NearbyHostRow: (await import("@/features/pairing/pair-device/nearby-host-row")).NearbyHostRow,
  discoverNearbyHosts: fixture.search,
  stopNearbyDiscovery: fixture.stop,
  subscribeNearbyHosts: fixture.subscribe,
  BrowserAccountComputers: () => null,
  DirectPairingDialog: (await import("@/features/pairing/pair-device/direct-pairing-dialog"))
    .DirectPairingDialog,
}));
vi.mock("@/features/pairing/pair-device/direct-pairing", () => ({
  requestDirectPairing: fixture.request,
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  verifyNearbyOwner: fixture.verify,
  getOwnerEnrollmentClient: () => ({ enroll: fixture.enroll }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostMutations: () => ({ enrollHost: fixture.save }),
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    children,
    visible,
    testID,
  }: React.PropsWithChildren<{ visible: boolean; testID: string }>) =>
    visible ? <div data-testid={testID}>{children}</div> : null,
  AdaptiveTextInput: Input,
}));
vi.mock("@/components/adaptive-text-input", () => ({ AdaptiveTextInput: Input }));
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
function Input({
  initialValue,
  testID,
  accessibilityLabel,
  onChangeText,
  editable,
}: {
  initialValue: string;
  testID: string;
  accessibilityLabel: string;
  onChangeText(value: string): void;
  editable?: boolean;
}) {
  const change = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => onChangeText(event.target.value),
    [onChangeText],
  );
  return (
    <input
      data-testid={testID}
      aria-label={accessibilityLabel}
      defaultValue={initialValue}
      onChange={change}
      disabled={editable === false}
    />
  );
}
const office = { name: "Office", baseUrl: "http://192.168.1.20:6792", transport: "http" };
const laptop = { name: "Laptop", baseUrl: "http://192.168.1.21:6792", transport: "http" };
const invitation = {
  kind: "amble-owner-lan-enrollment-v1",
  code: "123456",
  offer: { serverId: "office" },
  permissions: ["workspace.read"],
};
const profile = { serverId: "office" };
const noop = () => {};
beforeEach(() => {
  platform.native = true;
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  for (const mock of Object.values(fixture)) mock.mockReset();
  fixture.search.mockResolvedValue([office, laptop]);
  fixture.subscribe.mockImplementation(() => () => {});
  fixture.stop.mockResolvedValue(undefined);
  fixture.request.mockResolvedValue(undefined);
  fixture.verify.mockResolvedValue(invitation);
  fixture.enroll.mockResolvedValue(profile);
  fixture.save.mockImplementation(async (input) => {
    await input.enroll();
    return profile;
  });
});
afterEach(cleanup);
it("the hosted browser's account picker leaves with Close or Continue, not a Cancel button", () => {
  platform.native = false;
  const view = render(<NearbySearchModal visible onClose={vi.fn()} />);
  const body = within(view.getByTestId("add-host-nearby-modal"));
  expect(body.queryByRole("button", { name: "Cancel" })).toBeNull();
  expect(body.queryByRole("alert")).toBeNull();
  // No nearby search or manual address belongs to the hosted browser.
  expect(body.queryByText("Nearby computers")).toBeNull();
  expect(fixture.search).not.toHaveBeenCalled();
});
it("inline manual connection has no sheet or duplicate discovery and keeps invalid edits for correction", async () => {
  const close = vi.fn();
  const view = render(<NearbySearchModal visible inline onClose={close} />);
  expect(view.queryByTestId("add-host-nearby-modal")).toBeNull();
  expect(view.queryByText("Nearby computers")).toBeNull();
  expect(view.queryByRole("button", { name: "Enter the address of an Amble server" })).toBeNull();
  expect(fixture.search).not.toHaveBeenCalled();
  expect(fixture.subscribe).not.toHaveBeenCalled();
  fireEvent.change(view.getByLabelText("Host"), { target: { value: "8.8.8.8" } });
  fireEvent.click(view.getByRole("button", { name: "Continue" }));
  expect(view.getByRole("alert").textContent).toContain("PAIRING_REQUEST_FAILED");
  expect(fixture.request).not.toHaveBeenCalled();
  view.rerender(<NearbySearchModal visible={false} inline onClose={close} />);
  view.rerender(<NearbySearchModal visible inline onClose={close} />);
  expect(view.queryByRole("alert")).toBeNull();
  expect((view.getByLabelText("Host") as HTMLInputElement).value).toBe("");
  fireEvent.change(view.getByLabelText("Host"), { target: { value: "192.168.1.20" } });
  fireEvent.change(view.getByLabelText("Port"), { target: { value: "6792" } });
  await act(async () => fireEvent.click(view.getByRole("button", { name: "Continue" })));
  expect(fixture.request).toHaveBeenCalledWith("http://192.168.1.20:6792", expect.any(AbortSignal));
  // Closing code entry returns to the inline form with the address preserved.
  fireEvent.click(
    within(view.getByTestId("direct-pairing-dialog")).getByRole("button", { name: "Cancel" }),
  );
  expect((view.getByLabelText("Host") as HTMLInputElement).value).toBe("192.168.1.20");
  fireEvent.click(view.getByRole("button", { name: "Cancel" }));
  expect(close).toHaveBeenCalledOnce();
});
async function select(view: ReturnType<typeof render>, name = "Office") {
  const button = await view.findByRole("button", { name: `Use ${name}` });
  await act(async () => fireEvent.click(button));
}
function enter(view: ReturnType<typeof render>, code = "123456") {
  fireEvent.change(view.getByTestId("direct-pairing-code"), { target: { value: code } });
}
it("keeps discovery in the body and opens code-only entry in a separate popup", async () => {
  const view = render(<NearbySearchModal visible onClose={noop} />);
  await select(view);
  const body = within(view.getByTestId("add-host-nearby-modal"));
  expect(body.getByRole("button", { name: "Use Office" })).toBeTruthy();
  expect(body.queryByTestId("direct-pairing-code")).toBeNull();
  expect(body.queryByTestId("direct-address-form")).toBeNull();
  expect(view.getByTestId("direct-pairing-dialog")).toBeTruthy();
  expect(view.queryByText(/scan|verification QR|verification link/i)).toBeNull();
  expect(fixture.request).toHaveBeenCalledWith(office.baseUrl, expect.any(AbortSignal));
  expect(fixture.verify).not.toHaveBeenCalled();
  expect(fixture.save).not.toHaveBeenCalled();
});
it.each(["Close pairing code", "Dismiss pairing code", "Cancel"])(
  "dismisses with %s and reopens a fresh code field",
  async (label) => {
    const closed = vi.fn();
    const view = render(<NearbySearchModal visible onClose={closed} />);
    await select(view);
    enter(view, "123");
    const button =
      label === "Cancel"
        ? within(view.getByTestId("direct-pairing-dialog")).getByRole("button", { name: label })
        : view.getByRole("button", { name: label });
    fireEvent.click(button);
    expect(view.queryByTestId("direct-pairing-dialog")).toBeNull();
    expect(closed).not.toHaveBeenCalled();
    await select(view);
    expect((view.getByTestId("direct-pairing-code") as HTMLInputElement).value).toBe("");
    expect(fixture.request).toHaveBeenCalledTimes(2);
  },
);
it("verifies the full code before using the existing enrollment and save lifecycle", async () => {
  const saved = vi.fn(),
    closed = vi.fn();
  const view = render(<NearbySearchModal visible onClose={closed} onSaved={saved} />);
  await select(view);
  enter(view, "12345");
  expect(fixture.verify).not.toHaveBeenCalled();
  await act(async () => enter(view));
  expect(fixture.verify).toHaveBeenCalledWith(
    { baseUrl: office.baseUrl, code: "123456" },
    expect.any(AbortSignal),
  );
  expect(fixture.enroll).toHaveBeenCalledExactlyOnceWith(invitation);
  expect(fixture.save).toHaveBeenCalledWith({ invitation, enroll: expect.any(Function) });
  expect(saved).toHaveBeenCalledWith({
    profile,
    serverId: "office",
    hostname: "Office",
    isNewHost: true,
  });
  expect(closed).toHaveBeenCalledOnce();
  expect(view.queryByTestId("direct-pairing-dialog")).toBeNull();
});
it("denies wrong codes without enrollment, and offers a code retry without another host notification", async () => {
  fixture.verify.mockRejectedValueOnce(new Error("raw credential detail"));
  const view = render(<NearbySearchModal visible onClose={noop} />);
  await select(view);
  await act(async () => enter(view));
  expect(view.getByText(/OWNER_INVITATION_DENIED/)).toBeTruthy();
  expect(view.queryByText(/raw credential/)).toBeNull();
  expect(fixture.save).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(view.getByRole("button", { name: "Connect" })));
  expect(fixture.save).toHaveBeenCalledOnce();
  expect(fixture.request).toHaveBeenCalledOnce();
});
it("retires a pending verification when dismissed and ignores it after another host opens", async () => {
  let finish!: (value: unknown) => void;
  fixture.verify.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const saved = vi.fn();
  const view = render(<NearbySearchModal visible onClose={noop} onSaved={saved} />);
  await select(view);
  enter(view);
  const signal = fixture.verify.mock.calls[0][1];
  fireEvent.click(view.getByRole("button", { name: "Dismiss pairing code" }));
  await select(view, "Laptop");
  await act(async () => finish(invitation));
  expect(signal.aborted).toBe(true);
  expect(fixture.save).not.toHaveBeenCalled();
  expect(saved).not.toHaveBeenCalled();
  expect(view.getByText("Pair with Laptop")).toBeTruthy();
});
it("allows dismissal while notifying or saving and never revives a closed popup", async () => {
  let notified!: () => void;
  fixture.request.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      notified = resolve;
    }),
  );
  const saved = vi.fn(),
    closed = vi.fn();
  const view = render(<NearbySearchModal visible onClose={closed} onSaved={saved} />);
  await select(view);
  const requestSignal = fixture.request.mock.calls[0][1];
  fireEvent.click(view.getByRole("button", { name: "Close pairing code" }));
  await act(async () => notified());
  expect(requestSignal.aborted).toBe(true);
  await select(view);
  let finish!: () => void;
  fixture.enroll.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  await act(async () => enter(view));
  fireEvent.click(view.getByRole("button", { name: "Close pairing code" }));
  await act(async () => finish());
  expect(saved).not.toHaveBeenCalled();
  expect(closed).not.toHaveBeenCalled();
  expect(view.queryByTestId("direct-pairing-dialog")).toBeNull();
});
it("blocks code entry after a notification failure and retires work when the parent hides", async () => {
  fixture.request.mockRejectedValueOnce(new Error("OWNER_PAIRING_RATE_LIMITED"));
  const view = render(<NearbySearchModal visible onClose={noop} />);
  await select(view);
  expect(view.getByText(/OWNER_PAIRING_RATE_LIMITED/)).toBeTruthy();
  expect(view.queryByTestId("direct-pairing-code")).toBeNull();
  await act(async () => fireEvent.click(view.getByRole("button", { name: "Try again" })));
  expect(view.getByTestId("direct-pairing-code")).toBeTruthy();
  const signal = fixture.request.mock.calls[1][1];
  view.rerender(<NearbySearchModal visible={false} onClose={noop} />);
  expect(signal.aborted).toBe(true);
  expect(view.queryByTestId("direct-pairing-dialog")).toBeNull();
});
it("renders streamed discoveries before the six-second scan resolves", async () => {
  let emit!: (hosts: Array<typeof office>) => void;
  fixture.subscribe.mockImplementationOnce((listener: (hosts: Array<typeof office>) => void) => {
    emit = listener;
    return () => {};
  });
  fixture.search.mockReturnValueOnce(new Promise(() => {}));
  const view = render(<NearbySearchModal visible onClose={noop} />);
  expect(fixture.subscribe).toHaveBeenCalledOnce();
  await act(async () => emit([office]));
  // The host renders from the streamed snapshot while the scan is still running.
  expect(view.getByRole("button", { name: "Use Office" })).toBeTruthy();
  expect(view.getByText(/Select a computer to pair with its six-digit code/)).toBeTruthy();
});
it("forces a new scan when the user refreshes nearby computers", async () => {
  const view = render(<NearbySearchModal visible onClose={noop} />);
  await select(view);
  fixture.search.mockClear();
  await act(async () =>
    fireEvent.click(view.getByRole("button", { name: "Refresh nearby computers" })),
  );
  expect(fixture.search).toHaveBeenCalledWith({ force: true });
});
it("keeps a validated manual address fallback without embedding pairing fields", async () => {
  fixture.search.mockResolvedValue([]);
  const view = render(<NearbySearchModal visible onClose={noop} />);
  expect(await view.findByText(/No nearby computers found/)).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Enter the address of an Amble server" }));
  const address = view.getByTestId("direct-host-input");
  fireEvent.change(address, { target: { value: "public.example.test" } });
  fireEvent.click(view.getByRole("button", { name: "Continue" }));
  expect(fixture.request).not.toHaveBeenCalled();
  fireEvent.change(address, { target: { value: "192.168.1.20" } });
  fireEvent.change(view.getByTestId("direct-port-input"), { target: { value: "6792" } });
  await act(async () => fireEvent.click(view.getByRole("button", { name: "Continue" })));
  expect(fixture.request).toHaveBeenCalledWith(office.baseUrl, expect.any(AbortSignal));
  expect(
    within(view.getByTestId("direct-address-form")).queryByTestId("direct-pairing-code"),
  ).toBeNull();
});

it("shows one discovery message when nearby search is unavailable", async () => {
  fixture.search.mockRejectedValueOnce(new Error("NET_DISCOVERY_BLOCKED"));
  const view = render(<NearbySearchModal visible onClose={noop} />);
  expect(await view.findByText(/Nearby search is unavailable/)).toBeTruthy();
  expect(view.queryByText(/No nearby computers found/)).toBeNull();
});

it.each([
  "OWNER_ENROLLMENT_UNSAVED_FILES",
  "OWNER_ENROLLMENT_IN_PROGRESS",
  "OWNER_ENROLLMENT_BUSY",
  "OWNER_NATIVE_CLIENT_REQUIRED",
  "OWNER_REPAIR_REQUIRED",
])("preserves actionable %s recovery", async (diagnostic) => {
  fixture.verify.mockRejectedValueOnce(new Error(diagnostic));
  const view = render(<NearbySearchModal visible onClose={noop} />);
  await select(view);
  await act(async () => enter(view));
  expect(view.getByText(new RegExp(diagnostic))).toBeTruthy();
  expect(fixture.save).not.toHaveBeenCalled();
});
