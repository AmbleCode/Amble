/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  props: null as null | Record<string, unknown>,
  canAddDevice: true,
}));
vi.mock("@/features/pairing/pair-device", () => ({
  useCanAddDevice: () => fixture.canAddDevice,
  PairDeviceAccessSection: (props: Record<string, unknown>) => {
    fixture.props = props;
    return <div data-testid="add-device-section" />;
  },
}));
vi.mock("./pair-device-section", () => ({
  PairDeviceSection: () => <div data-testid="relay-pairing-section" />,
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
import { PairDeviceModal } from "./pair-device-modal";

afterEach(() => {
  cleanup();
  fixture.props = null;
  fixture.canAddDevice = true;
});

it("opens the Add a device sheet for the host and reports when it closes", () => {
  const onClose = vi.fn();
  const view = render(<PairDeviceModal serverId="local" visible onClose={onClose} />);
  expect(view.getByTestId("add-device-section")).toBeTruthy();
  expect(fixture.props).toMatchObject({ serverId: "local", openAddOnMount: true });
  (fixture.props?.onAddClosed as (() => void) | undefined)?.();
  expect(onClose).toHaveBeenCalledOnce();
});

it("renders nothing while closed", () => {
  const view = render(<PairDeviceModal serverId="local" visible={false} onClose={vi.fn()} />);
  expect(view.queryByTestId("add-device-section")).toBeNull();
});

it("shows the relay pairing code where devices can't be added", () => {
  fixture.canAddDevice = false;
  const view = render(<PairDeviceModal serverId="remote" visible onClose={vi.fn()} />);
  expect(view.getByTestId("relay-pairing-section")).toBeTruthy();
  expect(view.queryByTestId("add-device-section")).toBeNull();
});
