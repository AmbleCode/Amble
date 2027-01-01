/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { WindowsNetworkNotice } from "./windows-network-notice";

void i18n;
const fixture = vi.hoisted(() => ({ platform: "win32", open: vi.fn() }));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ platform: fixture.platform }),
  isElectronRuntime: () => false,
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: fixture.open }));

beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.platform = "win32";
  fixture.open.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("on Windows it says what helps and opens the network settings", () => {
  const view = render(<WindowsNetworkNotice />);
  expect(view.getByTestId("pair-device-windows-network")).toBeTruthy();
  fireEvent.click(view.getByText("Open network settings"));
  expect(fixture.open).toHaveBeenCalledWith("ms-settings:network");
});

test("other computers show nothing", () => {
  fixture.platform = "darwin";
  const view = render(<WindowsNetworkNotice />);
  expect(view.queryByTestId("pair-device-windows-network")).toBeNull();
});
