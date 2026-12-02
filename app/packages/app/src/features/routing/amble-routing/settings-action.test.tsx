/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AmbleRoutingSettingsAction } from "./settings-action";

Object.assign(globalThis, { React });
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("expo-router", () => ({ useRouter: () => router }));
const owner = vi.hoisted(() => ({ value: true }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => owner.value }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: {
    children: React.ReactNode;
    onPress: () => void;
    testID?: string;
  }) => (
    <button type="button" onClick={onPress} data-testid={testID}>
      {children}
    </button>
  ),
}));
afterEach(() => {
  cleanup();
  router.push.mockReset();
  owner.value = true;
});

test("opens Routing settings for the picker's host", () => {
  const view = render(<AmbleRoutingSettingsAction serverId="host-1" />);
  fireEvent.click(view.getByTestId("amble-routing-open-settings"));
  expect(router.push).toHaveBeenCalledOnce();
  const route = JSON.stringify(router.push.mock.calls[0]?.[0]);
  expect(route).toContain("host-1");
  expect(route).toContain("omniroute");
});

test("offers no link to a session that is not the owner", () => {
  owner.value = false;
  const view = render(<AmbleRoutingSettingsAction serverId="host-1" />);
  expect(view.queryByTestId("amble-routing-open-settings")).toBeNull();
});
