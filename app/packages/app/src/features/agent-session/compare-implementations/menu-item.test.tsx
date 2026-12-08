/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ComparisonMenuItem } from "./menu-item";

vi.mock("expo-router/react-navigation", () => ({ useIsFocused: () => true }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getAllKeys: vi.fn(async () => []) },
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenuItem: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="workspace-header-compare-implementations">{children}</div>
  ),
}));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({ settings: { compareImplementationsEnabled: true } }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => ({
    connectionStatus: "online",
    authFailureReason: null,
    connectionEpoch: 0,
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          workspaces: new Map([
            ["workspace", { projectId: "project", archivingAt: null, workspaceDirectory: "/work" }],
          ]),
          projects: new Map([["project", {}]]),
          serverInfo: {
            permissions: ["workspace.read", "workspace.write", "workspace.manage"],
            features: { gitTools: true, workspaceMultiplicity: true },
          },
        },
      },
    }),
}));
vi.mock("./runtime", () => ({ canReadComparisons: () => true }));
afterEach(cleanup);

it("hides the Workspace More entry while the owner switch is off", () => {
  const view = render(<ComparisonMenuItem serverId="host" workspaceId="workspace" />);
  expect(view.queryByTestId("workspace-header-compare-implementations")).toBeNull();
});
