/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ViewerRecoveryState } from "./viewer-recovery-model";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: React.PropsWithChildren<{ onPress?: () => void; testID?: string }>) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));

import { ViewerRecoveryNotice } from "./viewer-recovery";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(cleanup);

function state(overrides: Partial<ViewerRecoveryState>): ViewerRecoveryState {
  return {
    kind: "interrupted",
    code: null,
    canReconnect: true,
    showInvitation: false,
    ...overrides,
  };
}

it("offers reconnect first and back second for a temporary interruption", () => {
  const onReconnect = vi.fn();
  const onBackToApps = vi.fn();
  const view = render(
    <ViewerRecoveryNotice
      state={state({ code: "PREVIEW_DISCONNECTED" })}
      errorText="PREVIEW_DISCONNECTED · The host disconnected."
      onReconnect={onReconnect}
      onBackToApps={onBackToApps}
    />,
  );
  expect(view.getByTestId("viewer-recovery-heading").textContent).toBe(
    "clientErrors.recovery.interruptedTitle",
  );
  expect(view.getByTestId("viewer-recovery-body").textContent).toBe(
    "clientErrors.recovery.interruptedBody",
  );
  fireEvent.click(view.getByTestId("viewer-recovery-reconnect"));
  fireEvent.click(view.getByTestId("viewer-recovery-back"));
  expect(onReconnect).toHaveBeenCalledTimes(1);
  expect(onBackToApps).toHaveBeenCalledTimes(1);
});

it("names a confirmed stopped app restart as Start app", () => {
  const view = render(
    <ViewerRecoveryNotice
      state={state({ kind: "launchFailed", code: "PREVIEW_APP_STOPPED" })}
      onReconnect={vi.fn()}
      onBackToApps={vi.fn()}
    />,
  );
  expect(view.getByTestId("viewer-recovery-reconnect").textContent).toBe("Start app");
});

it("does not offer reconnect for a confirmed revocation and points at invitations", () => {
  const onReconnect = vi.fn();
  const onUseInvitation = vi.fn();
  const view = render(
    <ViewerRecoveryNotice
      state={state({ kind: "revoked", canReconnect: false, showInvitation: true })}
      onReconnect={onReconnect}
      onBackToApps={vi.fn()}
      onUseInvitation={onUseInvitation}
    />,
  );
  expect(view.queryByTestId("viewer-recovery-reconnect")).toBeNull();
  fireEvent.click(view.getByTestId("viewer-recovery-back"));
  fireEvent.click(view.getByTestId("viewer-recovery-invitation"));
  expect(onUseInvitation).toHaveBeenCalledTimes(1);
});

it("offers no reconnect and no invitation for update-required", () => {
  const view = render(
    <ViewerRecoveryNotice
      state={state({ kind: "updateRequired", canReconnect: false, showInvitation: false })}
      onReconnect={vi.fn()}
      onBackToApps={vi.fn()}
      onUseInvitation={vi.fn()}
    />,
  );
  expect(view.getByTestId("viewer-recovery-heading").textContent).toBe(
    "clientErrors.recovery.updateRequiredTitle",
  );
  expect(view.queryByTestId("viewer-recovery-reconnect")).toBeNull();
  expect(view.queryByTestId("viewer-recovery-invitation")).toBeNull();
  expect(view.getByTestId("viewer-recovery-back")).toBeTruthy();
});

it("shows the pending label while a reconnect is in flight", () => {
  const view = render(
    <ViewerRecoveryNotice state={state({})} busy onReconnect={vi.fn()} onBackToApps={vi.fn()} />,
  );
  expect(view.getByTestId("viewer-recovery-reconnect").textContent).toBe(
    "clientErrors.recovery.reconnecting",
  );
});

it("offers no reconnect when there is no exact saved connection", () => {
  const view = render(<ViewerRecoveryNotice state={state({})} onBackToApps={vi.fn()} />);
  expect(view.queryByTestId("viewer-recovery-reconnect")).toBeNull();
  expect(view.getByTestId("viewer-recovery-back")).toBeTruthy();
});

it("always states the app-only scope in the footer", () => {
  const view = render(<ViewerRecoveryNotice state={state({})} onBackToApps={vi.fn()} />);
  expect(view.getByTestId("viewer-recovery")).toBeTruthy();
  expect(view.getByText("clientErrors.recovery.footerTitle")).toBeTruthy();
  expect(view.getByText("clientErrors.recovery.footerBody")).toBeTruthy();
});
