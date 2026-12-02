/**
 * @vitest-environment jsdom
 */
import React, { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { ImportSessionSheet } from "@/components/import-session-sheet";
import type { AgentIntakeClient } from "@/features/agent-session/agent-intake";

// The intake fixture does not exercise layout persistence or its toast runtime.
// Keep the same narrow layout fixture as the Import Session behavioral suite.
vi.mock("@/stores/workspace-layout-store", () => {
  const state = { hiddenAgentIdsByWorkspace: {}, movedAgentIdsByWorkspace: {} };
  return {
    useWorkspaceLayoutStore: Object.assign(
      (selector: (value: typeof state) => unknown) => selector(state),
      { getState: () => state },
    ),
  };
});

const { theme } = vi.hoisted(() => ({
  theme: {
    spacing: { 1: 4, 1.5: 6, 2: 8, 2.5: 10, 3: 12, 4: 16, 6: 24, 8: 32 },
    borderWidth: { 1: 1 },
    borderRadius: { md: 6, lg: 8, full: 9999 },
    fontSize: { xs: 11, sm: 13, base: 15 },
    fontFamily: { ui: "system-ui", mono: "monospace" },
    fontWeight: { normal: "400", medium: "500", semibold: "600" },
    iconSize: { sm: 14, md: 16, lg: 24 },
    opacity: { 50: 0.5 },
    shadow: { md: {} },
    colors: {
      foreground: "#fff",
      foregroundMuted: "#aaa",
      surface0: "#000",
      surface1: "#111",
      surface2: "#222",
      surface3: "#333",
      border: "#444",
      borderAccent: "#555",
      interactionHighlight: "rgba(255,255,255,0.08)",
      palette: { red: { 300: "#f87171" } },
    },
  },
}));

vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

vi.mock("react-native-unistyles", () => ({
  StyleSheet: {
    create: (factory: unknown) => (typeof factory === "function" ? factory(theme) : factory),
  },
  useUnistyles: () => ({ theme }),
  withUnistyles:
    (Component: React.ComponentType<Record<string, unknown>>) =>
    ({
      uniProps,
      ...rest
    }: {
      uniProps?: (theme: unknown) => Record<string, unknown>;
    } & Record<string, unknown>) => {
      const themed = uniProps ? uniProps(theme) : {};
      return React.createElement(Component, { ...rest, ...themed });
    },
}));

vi.mock("@/constants/layout", () => ({
  useIsCompactFormFactor: () => false,
}));

vi.mock("@/components/provider-icons", () => ({
  getProviderIcon: () => () => null,
  useProviderIcon: () => () => null,
  useProviderIcons: () => () => () => null,
}));

vi.mock("lucide-react-native", async (original) => {
  const icon = (name: string) => {
    const Icon = () => React.createElement("span", { "data-icon": name });
    Icon.displayName = name;
    return Icon;
  };
  return {
    ...(await original<typeof import("lucide-react-native")>()),
    ChevronDown: icon("ChevronDown"),
    Inbox: icon("Inbox"),
    Layers: icon("Layers"),
    RotateCw: icon("RotateCw"),
  };
});

vi.mock("@/components/ui/loading-spinner", () => ({
  LoadingSpinner: () =>
    React.createElement("span", { "data-testid": "import-session-loading-spinner" }),
}));

vi.mock("@/components/ui/combobox", () => ({
  Combobox: () => null,
  ComboboxItem: ({ label }: { label: string }) => React.createElement("span", null, label),
}));

vi.mock("@/components/adaptive-text-input", () => ({
  AdaptiveTextInput: ({
    testID,
    onChangeText,
    placeholder,
  }: {
    testID?: string;
    onChangeText?: (value: string) => void;
    placeholder?: string;
  }) =>
    React.createElement("input", {
      "data-testid": testID,
      placeholder,
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChangeText?.(event.target.value),
    }),
}));

vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    header,
    children,
    testID,
  }: {
    visible: boolean;
    header?: { title: string; subtitle?: ReactNode; actions?: ReactNode };
    children: ReactNode;
    testID?: string;
  }) =>
    visible
      ? React.createElement(
          "section",
          { "data-testid": testID },
          React.createElement("h1", null, header?.title),
          header?.actions,
          children,
        )
      : null,
}));

vi.mock("react-native", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("react-native");
  return actual;
});

const mockSnapshot = vi.hoisted(() => ({
  current: {
    entries: undefined as ProviderSnapshotEntry[] | undefined,
    supportsSnapshot: false,
  },
}));

vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({
    entries: mockSnapshot.current.entries,
    supportsSnapshot: mockSnapshot.current.supportsSnapshot,
  }),
}));

vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => true,
  useHostFeatureAvailability: () => true,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [{ serverId: "server-1", label: "workbench" }],
}));

vi.mock("@/projects/host-projects", () => ({
  useHostProjects: () => [],
}));

function createSnapshotEntry(provider: string): ProviderSnapshotEntry {
  return { provider, status: "ready", enabled: true, label: provider };
}

/** Built in its own scope so the JSX props are not inline object allocations. */
function makeSessionsClient(
  fetchRecentProviderSessions: unknown,
  importAgent: unknown,
): Pick<DaemonClient, "fetchRecentProviderSessions" | "importAgent"> {
  return { fetchRecentProviderSessions, importAgent } as unknown as Pick<
    DaemonClient,
    "fetchRecentProviderSessions" | "importAgent"
  >;
}

function makeIntakeClient(searchForge: unknown, createAgent: unknown): AgentIntakeClient {
  return { searchForge, createAgent } as unknown as AgentIntakeClient;
}

describe("ImportSessionSheet link/message intake mount", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the intake affordance and routes a created message task like an import", async () => {
    mockSnapshot.current = {
      entries: [createSnapshotEntry("claude")],
      supportsSnapshot: true,
    };

    const fetchRecentProviderSessions = vi.fn(async () => ({
      requestId: "recent-provider-sessions",
      entries: [],
    }));
    const importAgent = vi.fn();
    const searchForge = vi.fn(async () => ({
      items: [],
      authState: "authenticated",
      error: null,
    }));
    const createAgent = vi.fn(
      async (_options: { config: Record<string, unknown>; workspaceId?: string }) => ({
        id: "agent-intake-1",
      }),
    );
    const onImportedAgent = vi.fn();
    const onClose = vi.fn();

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const client = makeSessionsClient(fetchRecentProviderSessions, importAgent);
    const intakeClient = makeIntakeClient(searchForge, createAgent);

    render(
      <QueryClientProvider client={queryClient}>
        <ImportSessionSheet
          initialSource="provider"
          visible
          client={client}
          intakeClient={intakeClient}
          serverId="server-1"
          cwd="/repo/paseo"
          workspaceId="ws-current"
          remoteUrl="https://github.com/acme/paseo.git"
          onClose={onClose}
          onImportedAgent={onImportedAgent}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByTestId("import-session-intake-toggle"));
    await screen.findByTestId("agent-intake-form");

    fireEvent.change(screen.getByTestId("agent-intake-form-input"), {
      target: { value: "Standup: take the flaky test tonight" },
    });
    fireEvent.click(screen.getByTestId("agent-intake-form-submit"));

    await waitFor(() => expect(createAgent).toHaveBeenCalledTimes(1));
    expect(searchForge).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onImportedAgent).toHaveBeenCalledWith("agent-intake-1");
    const call = createAgent.mock.calls[0]?.[0] as {
      config: Record<string, unknown>;
      workspaceId?: string;
    };
    expect(call.config).toEqual({ provider: "claude", cwd: "/repo/paseo" });
    expect(call.workspaceId).toBe("ws-current");
  });

  it("hides the intake affordance when the host has no enabled provider", async () => {
    mockSnapshot.current = { entries: [], supportsSnapshot: true };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const client = makeSessionsClient(
      vi.fn(async () => ({ requestId: "recent-provider-sessions", entries: [] })),
      vi.fn(),
    );
    const intakeClient = makeIntakeClient(vi.fn(), vi.fn());

    render(
      <QueryClientProvider client={queryClient}>
        <ImportSessionSheet
          initialSource="provider"
          visible
          client={client}
          intakeClient={intakeClient}
          serverId="server-1"
          cwd="/repo/paseo"
          workspaceId="ws-current"
          onClose={vi.fn()}
          onImportedAgent={vi.fn()}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.queryByTestId("import-session-intake-toggle")).toBeNull());
  });
});
