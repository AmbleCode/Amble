/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { RefreshDevicesAndApps } from "./update-pairings";
const actions = vi.hoisted(() => ({
  bridgeAvailable: true,
  owner: vi.fn(async () => {}),
  viewer: vi.fn(async () => {}),
  grants: vi.fn(async () => ({
    associated: 0,
    grants: 0,
    failures: 0,
    code: null as string | null,
  })),
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  updateOwnerSavedPairings: actions.owner,
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () =>
    actions.bridgeAvailable
      ? {
          updateSavedPairings: actions.viewer,
          syncAccountGrants: actions.grants,
        }
      : undefined,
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
vi.mock("react-native", () => ({
  Text: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  View: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({ container: {}, text: {} }) },
}));
vi.stubGlobal("React", React);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  actions.bridgeAvailable = true;
});
test("updating saved pairings requires explicit action and calls both private grant families", async () => {
  const view = render(<RefreshDevicesAndApps />);
  expect(actions.owner).not.toHaveBeenCalled();
  expect(actions.viewer).not.toHaveBeenCalled();
  expect(actions.grants).not.toHaveBeenCalled();
  expect(view.queryByText("Update saved pairings")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Refresh devices and apps" }));
  await waitFor(() => expect(view.getByText("Devices and apps refreshed.")).toBeTruthy());
  expect(actions.owner).toHaveBeenCalledOnce();
  expect(actions.viewer).toHaveBeenCalledOnce();
  expect(actions.grants).toHaveBeenCalledOnce();
});

test("an unavailable owner pairing does not skip app pairings or expose raw failures", async () => {
  actions.owner.mockRejectedValueOnce(new Error("private transport details"));
  const view = render(<RefreshDevicesAndApps />);
  fireEvent.click(view.getByRole("button", { name: "Refresh devices and apps" }));
  await waitFor(() =>
    expect(view.getByText(/Some saved pairings could not be refreshed/)).toBeTruthy(),
  );
  expect(actions.viewer).toHaveBeenCalledOnce();
  expect(view.queryByText(/private transport/)).toBeNull();
  expect(view.queryByText("Devices and apps refreshed.")).toBeNull();
});

test("a pairing from a different installation still requires a new invitation", async () => {
  actions.viewer.mockRejectedValueOnce(new Error("PAIRING_REAPPROVAL_REQUIRED"));
  const view = render(<RefreshDevicesAndApps />);
  fireEvent.click(view.getByRole("button", { name: "Refresh devices and apps" }));
  await waitFor(() => expect(view.getByText(/needs a new invitation from its host/)).toBeTruthy());
  expect(view.queryByText("Devices and apps refreshed.")).toBeNull();
});

test("a structured unavailable result never reports refresh success", async () => {
  actions.grants.mockResolvedValueOnce({
    associated: 0,
    grants: 0,
    failures: 0,
    code: "PREVIEW_CLIENT_UNAVAILABLE",
  });
  const view = render(<RefreshDevicesAndApps />);
  fireEvent.click(view.getByRole("button", { name: "Refresh devices and apps" }));
  await waitFor(() =>
    expect(
      view.getByText(
        "App preview is unavailable in this version of Amble. Saved apps remain on this device. Use a supported client to try the app. (PREVIEW_CLIENT_UNAVAILABLE)",
      ).textContent,
    ).toContain("PREVIEW_CLIENT_UNAVAILABLE"),
  );
  expect(view.queryByText("Devices and apps refreshed.")).toBeNull();
});

test("an unavailable preview bridge does not report refreshed apps", async () => {
  actions.bridgeAvailable = false;
  const view = render(<RefreshDevicesAndApps />);
  fireEvent.click(view.getByRole("button", { name: "Refresh devices and apps" }));
  await waitFor(() =>
    expect(
      view.getByText(
        "App preview is unavailable in this version of Amble. Saved apps remain on this device. Use a supported client to try the app. (PREVIEW_CLIENT_UNAVAILABLE)",
      ).textContent,
    ).toContain("PREVIEW_CLIENT_UNAVAILABLE"),
  );
  expect(actions.owner).toHaveBeenCalledOnce();
  expect(actions.viewer).not.toHaveBeenCalled();
  expect(view.queryByText("Devices and apps refreshed.")).toBeNull();
});

test("a signed-out result gives the account recovery step", async () => {
  actions.grants.mockResolvedValueOnce({
    associated: 0,
    grants: 0,
    failures: 0,
    code: "ACCOUNT_AUTH_REQUIRED",
  });
  const view = render(<RefreshDevicesAndApps />);
  fireEvent.click(view.getByRole("button", { name: "Refresh devices and apps" }));
  await waitFor(() =>
    expect(
      view.getByText("Sign in to restore account apps, then refresh again. (ACCOUNT_AUTH_REQUIRED)")
        .textContent,
    ).toContain("ACCOUNT_AUTH_REQUIRED"),
  );
});

test("partial host failures keep successful grants visible", async () => {
  actions.grants.mockResolvedValueOnce({ associated: 2, grants: 1, failures: 1, code: null });
  const view = render(<RefreshDevicesAndApps />);
  fireEvent.click(view.getByRole("button", { name: "Refresh devices and apps" }));
  await waitFor(() =>
    expect(
      view.getByText(
        "1 account app grants refreshed; 1 host requests failed. Connect to those hosts and refresh again. (PREVIEW_CONNECTION_FAILED)",
      ).textContent,
    ).toContain("PREVIEW_CONNECTION_FAILED"),
  );
  expect(view.queryByText("Devices and apps refreshed.")).toBeNull();
});
