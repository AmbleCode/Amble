/** @vitest-environment jsdom */
import React, {
  useCallback,
  useState,
  type ChangeEvent,
  type ElementType,
  type ReactNode,
} from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { McpToolsSection } from "./section";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";

const REMOTE_SERVER: McpServerSummary = {
  name: "docs",
  transport: "http",
  command: null,
  host: "mcp.example.com",
  url: "https://mcp.example.com",
  alwaysLoad: false,
  envNames: [],
  headerNames: [],
};

const fixture = vi.hoisted(() => ({
  canManage: true,
  oauthSupported: false,
  signIn: vi.fn(
    async (
      _name: string,
      _options?: { allowPrivateAddress: true },
    ): Promise<{ state: string; errorCode?: string } | undefined> => undefined,
  ),
  registry: {
    servers: [] as McpServerSummary[],
    isLoading: false,
    error: null as string | null,
    supported: true,
    isConnected: true,
    save: vi.fn(async () => ({ ok: true })),
    refresh: vi.fn(),
  },
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => {
      const rendered = String(values?.defaultValue ?? key).replace(
        /\{\{(\w+)\}\}/g,
        (_match, name: string) => String(values?.[name] ?? ""),
      );
      // Keep the interpolation values visible so a test can prove what reached the dialog.
      const extras = Object.entries(values ?? {})
        .filter(([name]) => name !== "defaultValue")
        .map(([name, value]) => `${name}=${String(value)}`)
        .join(",");
      return extras ? `${rendered}|${extras}` : rendered;
    },
  }),
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: (Component: ElementType) => Component,
}));
vi.mock("@/stores/session-store", () => {
  const getState = () => ({
    sessions: {
      host: {
        serverInfo: {
          hostname: "Computer",
          permissions: fixture.canManage ? ["daemon.manage"] : [],
        },
      },
      other: { serverInfo: { hostname: "Other", permissions: ["daemon.manage"] } },
    },
  });
  const useSessionStore = Object.assign(
    (select: (state: unknown) => unknown) => select(getState()),
    { getState, subscribe: () => () => undefined },
  );
  return { useSessionStore };
});
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
  DESKTOP_WINDOW_CONTROLS_HEIGHT: 48,
  WORKSPACE_SECONDARY_HEADER_HEIGHT: 48,
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: [] }),
}));
vi.mock("./use-mcp-oauth", () => ({
  useMcpOauth: () => ({
    supported: fixture.oauthSupported,
    states: { docs: { state: "disconnected" } },
    signIn: fixture.signIn,
    signOut: async () => undefined,
  }),
}));
vi.mock("./use-mcp-registry", () => ({ useMcpRegistry: () => fixture.registry }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => false) }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    onPress,
    children,
    testID,
    disabled,
  }: {
    onPress?(): void;
    children: ReactNode;
    testID?: string;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onPress} data-testid={testID} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({
    children,
    testID,
    disabled,
  }: {
    children: ReactNode;
    testID?: string;
    disabled?: boolean;
  }) => (
    <button type="button" data-testid={testID} disabled={disabled}>
      {children}
    </button>
  ),
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    onSelect,
    testID,
  }: {
    children: ReactNode;
    onSelect(): void;
    testID?: string;
  }) => (
    <button type="button" onClick={onSelect} data-testid={testID}>
      {children}
    </button>
  ),
}));
vi.mock("./tools-list", () => ({
  McpToolsIntroduction: () => null,
  McpToolsList: ({
    state,
    onAdd,
    onPaste,
    oauth,
    embedded,
    query,
  }: {
    state: { kind: string };
    onAdd(): void;
    onPaste(): void;
    oauth?: { onSignIn(server: McpServerSummary): void };
    embedded?: boolean;
    query?: string;
  }) => {
    const signIn = useCallback(() => oauth?.onSignIn(REMOTE_SERVER), [oauth]);
    return (
      <div data-testid="registry-state" data-embedded={!!embedded} data-query={query ?? ""}>
        {state.kind}
        <button type="button" data-testid="registry-add" onClick={onAdd}>
          Add
        </button>
        <button type="button" data-testid="registry-paste" onClick={onPaste}>
          Paste
        </button>
        {oauth ? (
          <button type="button" data-testid="oauth-sign-in" onClick={signIn}>
            Sign in
          </button>
        ) : null}
      </div>
    );
  },
}));
vi.mock("./server-sheet", () => ({
  McpServerSheet: ({
    visible,
    target,
  }: {
    visible: boolean;
    target: { suggestedName?: string };
  }) => {
    const [draft, setDraft] = useState(target.suggestedName ?? "");
    const changeDraft = useCallback(
      (event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.value),
      [],
    );
    return (
      <div data-testid="editor" hidden={!visible}>
        <input data-testid="draft" value={draft} onChange={changeDraft} />
      </div>
    );
  },
}));
vi.mock("./paste-sheet", () => ({
  McpPasteSheet: ({ visible }: { visible: boolean }) => (
    <div data-testid="paste" hidden={!visible} />
  ),
}));
vi.mock("@/features/diagnostics/tool-connection-diagnostics", () => ({
  ToolDiagnosticsToolsSection: () => <div data-testid="diagnostics" />,
}));
beforeEach(() => {
  fixture.canManage = true;
  fixture.oauthSupported = false;
  Object.assign(fixture.registry, {
    servers: [],
    isLoading: false,
    error: null,
    supported: true,
    isConnected: true,
  });
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("Tools page composition", () => {
  it("shows the saved list, then diagnosis, and none of the setup that moved to Connections", () => {
    render(<McpToolsSection serverId="host" />);
    const registry = screen.getByTestId("registry-state");
    const diagnostics = screen.getByTestId("diagnostics");
    expect(
      registry.compareDocumentPosition(diagnostics) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByTestId("tools-catalog-layout")).toBeNull();
    expect(screen.queryByTestId("task-connections")).toBeNull();
    expect(screen.queryByTestId("tools-catalog-add-github")).toBeNull();
  });
  it("hides the retained editor after permission loss or disconnect", () => {
    const view = render(<McpToolsSection serverId="host" />);
    fireEvent.click(screen.getByTestId("registry-add"));
    fixture.canManage = false;
    view.rerender(<McpToolsSection serverId="host" />);
    expect((screen.getByTestId("editor") as HTMLElement).hidden).toBe(true);
    expect(screen.getByTestId("registry-state").textContent).toContain("denied");
    fixture.canManage = true;
    fixture.registry.isConnected = false;
    view.rerender(<McpToolsSection serverId="host" />);
    expect(screen.getByTestId("registry-state").textContent).toContain("offline");
    expect((screen.getByTestId("editor") as HTMLElement).hidden).toBe(true);
  });
  it("keeps older-host and error states distinct", () => {
    fixture.registry.supported = false;
    const view = render(<McpToolsSection serverId="host" />);
    expect(screen.getByTestId("registry-state").textContent).toContain("olderHost");
    fixture.registry.supported = true;
    fixture.registry.error = "HOST_UNAVAILABLE";
    view.rerender(<McpToolsSection serverId="host" />);
    expect(screen.getByTestId("registry-state").textContent).toContain("error");
  });
  it("keeps drafts bound to their computer", () => {
    const view = render(<McpToolsSection serverId="host" />);
    fireEvent.click(screen.getByTestId("registry-add"));
    view.rerender(<McpToolsSection serverId="other" />);
    expect(screen.queryByTestId("editor")).toBeNull();
  });
  it("resumes an unfinished draft instead of replacing it or opening a second sheet", () => {
    render(<McpToolsSection serverId="host" />);
    fireEvent.click(screen.getByTestId("registry-add"));
    fireEvent.change(screen.getByTestId("draft"), { target: { value: "unfinished" } });
    fireEvent.click(screen.getByTestId("registry-paste"));
    expect(screen.queryByTestId("paste")).toBeNull();
    expect((screen.getByTestId("draft") as HTMLInputElement).value).toBe("unfinished");
    expect(fixture.registry.save).not.toHaveBeenCalled();
  });
  it("names the server and asks before opening the host browser for sign-in", async () => {
    fixture.oauthSupported = true;
    const confirm = vi.mocked(confirmDialog);
    confirm.mockResolvedValueOnce(false);
    render(<McpToolsSection serverId="host" />);
    fireEvent.click(screen.getByTestId("oauth-sign-in"));
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    // The localized message is a key in this fixture; the host still has to be handed to it.
    expect(JSON.stringify(confirm.mock.calls[0]?.[0])).toContain("mcp.example.com");
    expect(fixture.signIn).not.toHaveBeenCalled();

    confirm.mockResolvedValueOnce(true);
    fireEvent.click(screen.getByTestId("oauth-sign-in"));
    await vi.waitFor(() => expect(fixture.signIn).toHaveBeenCalledWith("docs"));
  });
  it("warns once more before signing in to a private address", async () => {
    fixture.oauthSupported = true;
    const confirm = vi.mocked(confirmDialog);
    confirm.mockReset();
    confirm.mockResolvedValue(true);
    fixture.signIn.mockReset();
    fixture.signIn.mockResolvedValueOnce({
      state: "failed",
      errorCode: "MCP_OAUTH_PRIVATE_ADDRESS",
    });
    render(<McpToolsSection serverId="host" />);
    fireEvent.click(screen.getByTestId("oauth-sign-in"));
    await vi.waitFor(() =>
      expect(fixture.signIn).toHaveBeenLastCalledWith("docs", { allowPrivateAddress: true }),
    );
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
