/** @vitest-environment jsdom */
import React, { useCallback, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectContextSheet, type ProjectContextSheetProps } from "./sheet";
import type {
  DesignContextModel,
  DesignContextPanelProps,
} from "@/features/knowledge-and-memory/design-context";
import type { MigrationCompatibilityPanelProps } from "@/features/navigation/migration-compatibility";

const fixtures = vi.hoisted(() => ({
  push: vi.fn(),
  models: [] as DesignContextModel[],
  registryVisibility: [] as boolean[],
  registryObservers: new Set<symbol>(),
  providerOptions: [] as { enabled: boolean; cwd: string }[],
  registry: {
    isConnected: true,
    supported: true,
    error: null as string | null,
    isLoading: false,
    servers: [],
    save: vi.fn(),
  },
  canManage: true,
  repository: { load: vi.fn(async () => []), save: vi.fn(async () => undefined) },
}));
function observeRegistryVisibility(visible: boolean) {
  fixtures.registryVisibility.push(visible);
  const observer = Symbol("registry-observer");
  if (visible) fixtures.registryObservers.add(observer);
  return () => {
    fixtures.registryObservers.delete(observer);
    fixtures.registryVisibility.push(false);
  };
}
vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});
vi.mock("expo-router", () => ({ useRouter: () => ({ push: fixtures.push }) }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: unknown) => (typeof factory === "function" ? factory(lightTheme) : factory),
    },
    withUnistyles: (Component: React.ComponentType) => Component,
    useUnistyles: () => ({ theme: lightTheme }),
  };
});
vi.mock("@/components/ui/button", () => ({
  Button: ({
    onPress,
    children,
    testID,
    disabled,
  }: {
    onPress(): void;
    children: ReactNode;
    testID?: string;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onPress} data-testid={testID} disabled={disabled}>
      {children}
    </button>
  ),
}));
// The panels below render form controls; the sheet suite does not exercise them.
vi.mock("@/components/ui/select-field", () => ({ SelectField: () => null }));
vi.mock("@/components/ui/form-field", () => ({
  Field: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  FormTextInput: () => null,
}));
vi.mock("@/components/ui/scroll-view", () => ({
  ScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/adaptive-modal-sheet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/adaptive-modal-sheet")>()),
  AdaptiveModalSheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
    visible ? <div>{children}</div> : null,
}));
vi.mock("@/stores/session-store", () => {
  const snapshot = () => ({
    sessions: {
      host: {
        serverInfo: { permissions: fixtures.canManage ? ["daemon.manage"] : [] },
        agents: new Map<string, never>(),
        agentDetails: new Map<string, never>(),
      },
    },
  });
  return {
    useSessionStore: Object.assign(
      (selector: (state: unknown) => unknown) => selector(snapshot()),
      { getState: snapshot },
    ),
  };
});
// The real connected runtime stays mounted without a host lifecycle or transport.
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: (_serverId: string, options: { enabled: boolean; cwd: string }) => {
    fixtures.providerOptions.push(options);
    return { entries: [] };
  },
}));
vi.mock("@/features/mcp/mcp-servers", async () => {
  const { usePanelVisible } = await import("@/components/settings/panel-visibility");
  return {
    useMcpRegistry: () => {
      const visible = usePanelVisible();
      // The actual useMcpRegistry owns a TanStack query observer. Model its
      // disposal as well as visibility changes when the modal unmounts children.
      useEffect(() => observeRegistryVisibility(visible), [visible]);
      return fixtures.registry;
    },
    McpServerSheet: ({ visible }: { visible: boolean }) =>
      visible ? <div data-testid="connection-editor" /> : null,
  };
});
vi.mock("@/features/knowledge-and-memory/design-context", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/knowledge-and-memory/design-context")>();
  return {
    ...actual,
    designContextRepository: fixtures.repository,
    openDesignContext: (input: Parameters<typeof actual.openDesignContext>[0]) => {
      const model = actual.openDesignContext(input);
      fixtures.models.push(model);
      return model;
    },
    DesignContextPanel: function DesignPanel({ model, onUse, applying }: DesignContextPanelProps) {
      if (!model) throw new Error("The composed panel must receive its retained model");
      const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
      const start = useCallback(() => {
        model.start("note");
        model.change("title", "Keep this draft");
      }, [model]);
      const apply = useCallback(() => onUse(model.selection()), [model, onUse]);
      return (
        <div>
          <button type="button" data-testid="start-reference" onClick={start}>
            Start reference
          </button>
          <span data-testid="reference-draft">{state.draft?.title}</span>
          <button type="button" data-testid="apply-reference" disabled={applying} onClick={apply}>
            Use reference
          </button>
        </div>
      );
    },
  };
});
vi.mock("@/features/navigation/migration-compatibility", () => ({
  discoverProjectConfiguration: vi.fn(),
  MigrationCompatibilityPanel: function MigrationPanel({
    onOpenFile,
    onOpenTools,
  }: MigrationCompatibilityPanelProps) {
    const open = useCallback(() => onOpenFile?.("CLAUDE.md"), [onOpenFile]);
    return (
      <div>
        <button type="button" data-testid="open-instruction" onClick={open}>
          Open instruction
        </button>
        <button type="button" data-testid="open-tools" onClick={onOpenTools}>
          Tools
        </button>
      </div>
    );
  },
}));

function props(): ProjectContextSheetProps {
  return {
    serverId: "host",
    projectId: "project",
    projectName: "Project",
    computerName: "Computer",
    cwd: "/project",
    scopeKey: "host:project",
    client: { listDirectory: vi.fn() } as unknown as ProjectContextSheetProps["client"],
    visible: true,
    onClose: vi.fn(),
    onUse: vi.fn(async () => undefined),
  };
}
function selectedAgent(id: string): NonNullable<ProjectContextSheetProps["agent"]> {
  return {
    serverId: "host",
    id,
    provider: "codex",
    cwd: "/project",
    workspaceId: "workspace",
    model: "chosen-model",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastUserMessageAt: null,
    lastActivityAt: new Date(0),
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: true,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: "Project decision",
    parentAgentId: null,
    labels: {},
  };
}
function pendingApply() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}
beforeEach(() => {
  fixtures.models.length = 0;
  fixtures.registryVisibility.length = 0;
  fixtures.registryObservers.clear();
  fixtures.providerOptions.length = 0;
  fixtures.canManage = true;
  Object.assign(fixtures.registry, {
    isConnected: true,
    supported: true,
    error: null,
    isLoading: false,
  });
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("project context owner composition", () => {
  it.each([
    ["client", "success"],
    ["client", "failure"],
    ["agent", "success"],
    ["agent", "failure"],
  ] as const)(
    "ignores pending %s-swap %s completion and preserves the reference draft",
    async (identity, outcome) => {
      const pending = pendingApply();
      const input = { ...props(), agent: selectedAgent("original") };
      input.onUse = vi.fn(() => pending.promise);
      const view = render(<ProjectContextSheet {...input} />);
      await waitFor(() => expect(fixtures.models[0]?.getState().status).toBe("ready"));
      fireEvent.click(screen.getByTestId("start-reference"));
      fireEvent.click(screen.getByTestId("apply-reference"));
      expect(input.onUse).toHaveBeenCalledOnce();
      const replacement = { ...input };
      if (identity === "client") replacement.client = props().client;
      else replacement.agent = selectedAgent("replacement");
      view.rerender(<ProjectContextSheet {...replacement} />);
      await act(async () => {
        if (outcome === "success") pending.resolve();
        else pending.reject(new Error("Old apply failed"));
      });
      expect(input.onClose).not.toHaveBeenCalled();
      expect(screen.queryByText("projectContext.applied")).toBeNull();
      expect(screen.queryByText("projectContext.applyFailed")).toBeNull();
      expect(screen.getByTestId("reference-draft").textContent).toBe("Keep this draft");
      expect(fixtures.models).toHaveLength(1);
      expect(screen.getByTestId("apply-reference").hasAttribute("disabled")).toBe(false);
    },
  );
  // Agent software lives under the host's Tools section ("agents" is its older slug).
  it.each([
    ["agents", "tools"],
    ["skills", "skills"],
    ["tools", "mcp"],
    ["plugins", "plugins"],
  ])("keeps automation %s reachable through its existing Settings owner", (label, route) => {
    const input = props();
    render(<ProjectContextSheet {...input} />);
    fireEvent.click(screen.getByTestId("project-context-automation"));
    fireEvent.click(screen.getByRole("button", { name: `automationRecipes.${label}` }));
    expect(input.onClose).toHaveBeenCalledOnce();
    expect(fixtures.push).toHaveBeenCalledWith(expect.stringContaining(`/${route}`));
  });
  it("closes the context sheet before opening an existing instruction file", () => {
    const order: string[] = [];
    const onClose = vi.fn(() => order.push("closed"));
    const onOpenFile = vi.fn((path: string) => order.push(`opened:${path}`));
    render(<ProjectContextSheet {...props()} onClose={onClose} onOpenFile={onOpenFile} />);
    fireEvent.click(screen.getByTestId("project-context-compatibility"));
    fireEvent.click(screen.getByTestId("open-instruction"));
    expect(order).toEqual(["closed", "opened:CLAUDE.md"]);
  });
  it("pauses provider discovery in hidden sections and when the sheet closes", () => {
    const input = props();
    const view = render(<ProjectContextSheet {...input} />);
    expect(fixtures.providerOptions.at(-1)?.enabled).toBe(false);
    fireEvent.click(screen.getByTestId("project-context-compatibility"));
    expect(fixtures.providerOptions.at(-1)?.enabled).toBe(true);
    view.rerender(<ProjectContextSheet {...input} visible={false} />);
    expect(fixtures.providerOptions.at(-1)?.enabled).toBe(false);
  });
  it("retains the injected reference model and unsaved draft when client data disappears and modal content remounts", async () => {
    const input = props();
    const view = render(<ProjectContextSheet {...input} />);
    await waitFor(() => expect(fixtures.models[0]?.getState().status).toBe("ready"));
    fireEvent.click(screen.getByTestId("start-reference"));
    const model = fixtures.models[0];
    view.rerender(<ProjectContextSheet {...input} client={null} visible={false} />);
    view.rerender(<ProjectContextSheet {...input} client={null} />);
    expect(fixtures.models).toEqual([model]);
    expect(screen.getByTestId("reference-draft").textContent).toBe("Keep this draft");
  });
  it("suppresses late apply completion after the scope becomes hidden", async () => {
    let finish!: () => void;
    const input = props();
    input.onUse = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const view = render(<ProjectContextSheet {...input} />);
    fireEvent.click(screen.getByTestId("apply-reference"));
    expect(input.onUse).toHaveBeenCalledOnce();
    view.rerender(<ProjectContextSheet {...input} visible={false} />);
    await act(async () => finish());
    expect(input.onClose).not.toHaveBeenCalled();
  });
  it("retains Connections and the compatibility Tools shortcut", () => {
    const input = props();
    render(<ProjectContextSheet {...input} />);
    fireEvent.click(screen.getByTestId("project-context-connections"));
    expect(screen.getByTestId("task-connection-configure-github")).toBeTruthy();
    fireEvent.click(screen.getByTestId("project-context-compatibility"));
    fireEvent.click(screen.getByTestId("open-tools"));
    expect(input.onClose).toHaveBeenCalledOnce();
    expect(fixtures.push).toHaveBeenCalledWith(expect.stringContaining("/mcp"));
  });
  it("pauses the connection registry while hidden and retains its editor across tabs", () => {
    const input = props();
    const view = render(<ProjectContextSheet {...input} />);
    expect(fixtures.registryVisibility.at(-1)).toBe(false);
    expect(fixtures.registryObservers.size).toBe(0);
    fireEvent.click(screen.getByTestId("project-context-connections"));
    expect(fixtures.registryVisibility.at(-1)).toBe(true);
    expect(fixtures.registryObservers.size).toBe(1);
    fireEvent.click(screen.getByTestId("task-connection-configure-github"));
    expect(screen.getByTestId("connection-editor")).toBeTruthy();
    fireEvent.click(screen.getByTestId("project-context-references"));
    expect(fixtures.registryVisibility.at(-1)).toBe(false);
    expect(fixtures.registryObservers.size).toBe(0);
    expect(screen.queryByTestId("connection-editor")).toBeNull();
    fireEvent.click(screen.getByTestId("project-context-connections"));
    expect(screen.getByTestId("connection-editor")).toBeTruthy();
    expect(fixtures.registryObservers.size).toBe(1);
    view.rerender(<ProjectContextSheet {...input} visible={false} />);
    expect(fixtures.registryVisibility.at(-1)).toBe(false);
    expect(fixtures.registryObservers.size).toBe(0);
  });
  it("keeps the permission denial distinct and opens all tools through Settings", () => {
    fixtures.canManage = false;
    const input = props();
    render(<ProjectContextSheet {...input} />);
    fireEvent.click(screen.getByTestId("project-context-connections"));
    expect(screen.getByText("taskConnections.states.denied")).toBeTruthy();
    expect(screen.queryByTestId("task-connection-configure-github")).toBeNull();
    fireEvent.click(screen.getByTestId("task-connections-all"));
    expect(input.onClose).toHaveBeenCalledOnce();
    expect(fixtures.push).toHaveBeenCalledWith(expect.stringContaining("/mcp"));
  });
});
