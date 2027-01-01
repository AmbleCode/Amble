/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AddHostMethodModal } from "./add-host-method-modal";

const platform = vi.hoisted(() => ({ native: false, electron: true }));
vi.mock("@/desktop/host", () => ({ isElectronRuntime: () => platform.electron }));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  get isNative() {
    return platform.native;
  },
}));
function CodeInput({
  onChangeText,
  initialValue,
}: {
  onChangeText(value: string): void;
  initialValue: string;
}) {
  const change = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => onChangeText(event.target.value),
    [onChangeText],
  );
  return <input data-testid="add-host-access-code" defaultValue={initialValue} onChange={change} />;
}
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/press-highlight", () => ({
  PressHighlight: ({
    onPress,
    children,
    accessibilityLabel,
  }: React.PropsWithChildren<{ onPress(): void; accessibilityLabel?: string }>) => (
    <button type="button" aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ visible, children }: React.PropsWithChildren<{ visible: boolean }>) =>
    visible ? <div>{children}</div> : null,
  AdaptiveTextInput: CodeInput,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ onPress, children }: React.PropsWithChildren<{ onPress(): void }>) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));

afterEach(cleanup);

const noop = () => {};
const props = {
  visible: true,
  onClose: noop,
  onDirectConnection: noop,
  onRemoteSsh: noop,
  onScanQr: noop,
  onPasteLink: noop,
};

it("offers Nearby Search and validates the typed code before sending exactly six digits", () => {
  const onPairCode = vi.fn();
  const onNearby = vi.fn();
  const view = render(
    <AddHostMethodModal {...props} onNearby={onNearby} onPairCode={onPairCode} />,
  );
  fireEvent.click(view.getByLabelText("Nearby Search"));
  expect(onNearby).toHaveBeenCalledOnce();
  const input = view.getByTestId("add-host-access-code");
  fireEvent.change(input, { target: { value: "123" } });
  fireEvent.click(view.getByText("Continue"));
  expect(view.getByText("Enter a six-digit access code.")).toBeTruthy();
  expect(onPairCode).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "123 456" } });
  fireEvent.click(view.getByText("Continue"));
  expect(onPairCode).toHaveBeenCalledExactlyOnceWith("123456");
});

it("labels the account list for browsers and hides the code field", () => {
  platform.electron = false;
  const view = render(<AddHostMethodModal {...props} onNearby={noop} onPairCode={noop} />);
  platform.electron = true;
  expect(view.getByLabelText("Your computers")).toBeTruthy();
  expect(view.queryByTestId("add-host-access-code")).toBeNull();
});

it("shows neither Nearby Search nor the code field when the flow does not supply them", () => {
  const view = render(<AddHostMethodModal {...props} />);
  expect(view.queryByLabelText("Nearby Search")).toBeNull();
  expect(view.queryByTestId("add-host-access-code")).toBeNull();
});

// Ported from the retired components/add-host-method-modal.test.tsx. Its "Advanced connection"
// disclosure no longer exists: the chooser lists Remote SSH directly.
it("sends exactly the six digits typed and lists Remote SSH without a disclosure", () => {
  const onPairCode = vi.fn();
  const view = render(<AddHostMethodModal {...props} onNearby={noop} onPairCode={onPairCode} />);
  expect(view.queryByText("My computer")).toBeNull();
  expect(view.getByText("Nearby Search")).toBeTruthy();
  expect(view.queryByText("Advanced connection")).toBeNull();
  expect(view.getByText("pairing.connectionMethods.remoteSsh.title")).toBeTruthy();
  const input = view.getByTestId("add-host-access-code");
  fireEvent.change(input, { target: { value: "12345" } });
  fireEvent.click(view.getByText("Continue"));
  expect(view.getByText("Enter a six-digit access code.")).toBeTruthy();
  expect(onPairCode).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "123456" } });
  fireEvent.click(view.getByText("Continue"));
  expect(onPairCode).toHaveBeenCalledExactlyOnceWith("123456");
});

it("offers joining a shared chat where the host flow supplies it, in place of the code box", () => {
  const onJoinSharedChat = vi.fn();
  const view = render(<AddHostMethodModal {...props} onJoinSharedChat={onJoinSharedChat} />);
  expect(view.queryByTestId("add-host-access-code")).toBeNull();
  fireEvent.click(view.getByLabelText("sharedChat.joinOption"));
  expect(onJoinSharedChat).toHaveBeenCalledOnce();
});

it("splits every way to connect into Local and Remote, and each row does its own thing", () => {
  platform.native = true;
  platform.electron = false;
  const handlers = {
    onScanQr: vi.fn(),
    onNearby: vi.fn(),
    onDirectConnection: vi.fn(),
    onPasteLink: vi.fn(),
    onYourComputers: vi.fn(),
  };
  const view = render(<AddHostMethodModal {...props} {...handlers} />);
  platform.native = false;
  platform.electron = true;
  const press = (group: string, label: string) =>
    fireEvent.click(within(view.getByTestId(group)).getByLabelText(label));

  press("add-host-local", "pairing.connectionMethods.scanQr.title");
  press("add-host-local", "Nearby Search");
  press("add-host-local", "pairing.connectionMethods.direct.title");
  press("add-host-remote", "pairing.connectionMethods.pasteLink.title");
  press("add-host-remote", "Your computers");
  press("add-host-remote", "deviceList.connect.vpnTitle");

  expect(handlers.onScanQr).toHaveBeenCalledOnce();
  expect(handlers.onNearby).toHaveBeenCalledOnce();
  expect(handlers.onPasteLink).toHaveBeenCalledOnce();
  expect(handlers.onYourComputers).toHaveBeenCalledOnce();
  // The direct address and the VPN address are the same form.
  expect(handlers.onDirectConnection).toHaveBeenCalledTimes(2);
});
