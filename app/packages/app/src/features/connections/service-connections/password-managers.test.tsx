/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PasswordManagers } from "./password-managers";

const fixture = vi.hoisted(() => ({ managers: [] as Record<string, unknown>[] }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native", () => ({
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/components/settings/panel-visibility", () => ({ usePanelVisible: () => true }));
vi.mock("@/components/settings", () => {
  const Group = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    SettingsSection: Group,
    SettingsCard: Group,
    SettingsRow: () => null,
    SettingsAction: () => null,
    SettingsInput: () => null,
    SettingsSwitch: ({ hint, testID }: { hint: string; testID: string }) => (
      <div data-testid={testID}>{hint}</div>
    ),
  };
});
vi.mock("@/data/query", () => ({ useFetchQuery: () => ({ data: fixture.managers }) }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => true,
}));

function hintFor(entry: Record<string, unknown>): string | null {
  fixture.managers = [{ id: "bitwarden", enabled: true, unlocked: false, ...entry }];
  return render(<PasswordManagers serverId="host" />).getByTestId("password-manager-bitwarden")
    .textContent;
}

afterEach(cleanup);

describe("password manager rows", () => {
  test("asks to install only a tool that was not found", () => {
    expect(hintFor({ detected: false })).toBe("passwordManagers.notDetected");
  });

  test("says an installed tool did not answer instead of asking to install it", () => {
    expect(hintFor({ detected: true, notAnswering: true })).toBe("passwordManagers.notAnswering");
  });

  test("keeps saying unlocked when a later check is not answered", () => {
    expect(hintFor({ detected: true, unlocked: true, notAnswering: true })).toBe(
      "passwordManagers.unlockedAsks",
    );
  });
});
