/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { HostProfile } from "@/types/host-connection";
import { HostWakeSection } from "./host-wake-section";

const fixture = vi.hoisted(() => ({ connected: false, wake: vi.fn() }));
const Passthrough = vi.hoisted(
  () =>
    ({ children }: { children?: ReactNode }) =>
      children ?? null,
);
vi.mock("react-native", () => ({
  View: Passthrough,
  Text: Passthrough,
  useWindowDimensions: () => ({ width: 1000 }),
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("expo-router", () => ({ router: { push: () => {} } }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: {
    children?: ReactNode;
    onPress(): void;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/styles/settings", () => ({ settingsStyles: {} }));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsBlock: Passthrough,
}));
vi.mock("@/features/host-presence/host-wake", async () => ({
  HostWakeCard: (await import("@/features/host-presence/host-wake/wake-card")).HostWakeCard,
}));
vi.mock("@/features/host-presence/host-wake/use-host-wake", () => ({
  useHostWakeAction: () => ({ status: { status: "idle" }, wake: fixture.wake }),
}));
vi.mock("@/features/host-presence/host-wake/wake-setup", () => ({ WakeSetup: () => null }));
vi.mock("@/features/pairing/pair-device", () => ({ usePairDeviceAccessAvailable: () => true }));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useIsLocalDaemon: () => false }));
vi.mock("@/hosts/host-display-name", () => ({ hostDisplayName: () => "Study PC" }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/utils/host-routes", () => ({ buildSettingsHostSectionRoute: () => "/settings" }));
vi.mock("./settings-reveal", () => ({ requestSettingsReveal: () => {} }));

afterEach(cleanup);

const host = { serverId: "host" } as HostProfile;

it("offers Wake for a computer that is not connected", () => {
  fixture.connected = false;
  render(<HostWakeSection host={host} />);
  fireEvent.click(screen.getByTestId("host-wake-action"));
  expect(fixture.wake).toHaveBeenCalledOnce();
});

it("adds no card for a connected computer with current wake controls", () => {
  fixture.connected = true;
  render(<HostWakeSection host={host} />);
  expect(screen.queryByTestId("host-page-wake-card")).toBeNull();
});
