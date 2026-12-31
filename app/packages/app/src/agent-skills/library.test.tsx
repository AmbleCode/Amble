/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentSkillCatalogItem } from "@getpaseo/protocol/messages";

const libraryItems: AgentSkillCatalogItem[] = [
  {
    id: "library:alpha",
    name: "alpha",
    description: "Built-in group skill",
    source: "lyre",
    scope: "computer",
    installed: false,
    revision: "rev-1",
    editable: false,
    removable: false,
    providers: [],
    library: {
      group: "built-in",
      category: "productivity",
      hasScripts: false,
      needsHermes: false,
    },
  } as AgentSkillCatalogItem,
  {
    id: "library:beta",
    name: "beta",
    description: "Optional group skill",
    source: "lyre",
    scope: "computer",
    installed: false,
    revision: "rev-2",
    editable: false,
    removable: false,
    providers: [],
    library: {
      group: "optional",
      category: "productivity",
      hasScripts: false,
      needsHermes: false,
    },
  } as AgentSkillCatalogItem,
];

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));

vi.mock("@/components/settings/panel-visibility", () => ({
  usePanelVisible: () => true,
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
    disabled,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
    disabled?: boolean;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));

vi.mock("@/components/ui/search-field", () => ({
  SearchField: ({
    value,
    onChangeText,
    testID,
  }: {
    value: string;
    onChangeText: (next: string) => void;
    testID?: string;
  }) => (
    <input
      data-testid={testID}
      value={value}
      onChange={(event) => onChangeText(event.target.value)}
    />
  ),
}));

vi.mock("@/contexts/toast-context", () => ({
  useToast: () => ({ show: vi.fn(), error: vi.fn() }),
}));

vi.mock("@/data/query", () => ({
  useFetchQuery: () => ({
    data: libraryItems,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => true,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({
    listAgentSkillLibrary: vi.fn(),
    readAgentSkillCatalogEntry: vi.fn(),
    installAgentSkillLibraryEntry: vi.fn(),
    removeAgentSkillCatalogEntry: vi.fn(),
  }),
  useHostRuntimeIsConnected: () => true,
}));

vi.mock("@/stores/session-store", () => ({
  useSessionStore: (
    selector: (state: {
      sessions: Record<string, { serverInfo: { permissions: string[] } }>;
    }) => unknown,
  ) => selector({ sessions: { "srv-1": { serverInfo: { permissions: ["daemon.manage"] } } } }),
}));

vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: vi.fn(async () => false),
}));

import { SkillLibrarySection } from "./library";

afterEach(cleanup);

describe("SkillLibrarySection", () => {
  it("shows built-in and optional entries in one list without group tabs", () => {
    render(<SkillLibrarySection serverId="srv-1" computerName="Laptop" />);
    expect(screen.getByText("settings.host.skills.library.title")).toBeTruthy();
    expect(screen.queryByTestId("skill-library-built-in")).toBeNull();
    expect(screen.queryByTestId("skill-library-optional")).toBeNull();
    expect(screen.getByTestId("skill-library-row-alpha")).toBeTruthy();
    expect(screen.getByTestId("skill-library-row-beta")).toBeTruthy();
  });

  it("filters across the unified list", () => {
    render(<SkillLibrarySection serverId="srv-1" computerName="Laptop" />);
    fireEvent.change(screen.getByTestId("skill-library-search"), { target: { value: "beta" } });
    expect(screen.queryByTestId("skill-library-row-alpha")).toBeNull();
    expect(screen.getByTestId("skill-library-row-beta")).toBeTruthy();
  });
});
