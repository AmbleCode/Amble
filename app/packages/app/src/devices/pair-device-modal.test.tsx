/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock("@/features/pairing/pair-device/section", () => ({
  PairDeviceAccessSection: (props: Record<string, unknown>) => {
    fixture.props = props;
    return <div data-testid="add-device-section" />;
  },
}));
import { PairDeviceModal } from "./pair-device-modal";

afterEach(() => {
  cleanup();
  fixture.props = null;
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
