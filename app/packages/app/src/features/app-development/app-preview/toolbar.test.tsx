/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTerminalsQueryKey } from "@/screens/workspace/terminals/state";
import { testEvidenceKey, useTestEvidenceStore } from "@/features/verification/project-tests";
import { StudioToolbar } from "./toolbar";

const state = vi.hoisted(() => ({
  mode: "developer",
  client: { readFile: vi.fn(), getCheckoutDiff: vi.fn(), createTerminal: vi.fn() },
  toast: { error: vi.fn(), show: vi.fn() },
}));

vi.mock("@/panels/pane-context", () => ({
  usePaneContext: () => ({
    workspace: { serverId: "host-1", workspaceId: "workspace-1" },
  }),
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => state.client }));
vi.mock("expo-crypto", () => ({
  randomUUID: () => "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({ scripts: [], projectId: "project-1" }),
  useWorkspaceDirectory: () => "/project",
}));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({ settings: { experienceMode: state.mode } }),
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => state.toast };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/navigation/settings-navigation", () => ({ openProjectSettings: vi.fn() }));
vi.mock("./diagnosis", () => ({
  useAppDiagnosis: () => ({ askAgent: vi.fn(), pending: false }),
}));
vi.mock("./presentation", () => ({
  useStudioExpansion: () => ({ expanded: false, toggle: vi.fn() }),
}));
vi.mock("./screenshot-button", () => ({
  ScreenshotButton: () => <button type="button" data-testid="studio-attach-screenshot" />,
}));
vi.mock("./stop-button", () => ({
  PreviewStopButton: () => <button type="button" data-testid="studio-stop-preview" />,
}));
// Tests owns its real hook/control, and AdvancedTools renders its real mode-
// dependent subtree. Only external services and unrelated actions are mocked.
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: React.PropsWithChildren) => children,
  TooltipTrigger: ({ children }: React.PropsWithChildren) => children,
  TooltipContent: () => null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    testID,
    accessibilityLabel,
  }: React.PropsWithChildren<{
    onPress?: () => void;
    disabled?: boolean;
    testID?: string;
    accessibilityLabel?: string;
  }>) => (
    <button
      type="button"
      data-testid={testID}
      aria-label={accessibilityLabel}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));

const manifest = { bytes: JSON.stringify({ scripts: { test: "vitest run" } }) };
const created = { terminal: { id: "tests-1", name: "Tests", cwd: "/project" }, error: null };

beforeEach(() => {
  state.mode = "developer";
  state.client.readFile.mockReset().mockResolvedValue(manifest);
  state.client.getCheckoutDiff.mockReset().mockResolvedValue({ files: [], error: null });
  state.client.createTerminal.mockReset().mockResolvedValue(created);
  useTestEvidenceStore.setState({ records: {} });
  state.toast.error.mockReset();
  state.toast.show.mockReset();
});
afterEach(cleanup);

function renderToolbar(props: React.ComponentProps<typeof StudioToolbar> = {}) {
  const queryClient = new QueryClient();
  const content = () => (
    <QueryClientProvider client={queryClient}>
      <StudioToolbar {...props} />
    </QueryClientProvider>
  );
  const view = render(content());
  return { ...view, queryClient, rerenderToolbar: () => view.rerender(content()) };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("StudioToolbar composition", () => {
  it("keeps preview controls without offering to stop unrelated services for an unmanaged local page", () => {
    renderToolbar({ serviceScriptName: null });
    expect(screen.queryByTestId("studio-stop-preview")).toBeNull();
    expect(screen.getByTestId("studio-expand-preview")).toBeTruthy();
    expect(screen.getByTestId("studio-attach-screenshot")).toBeTruthy();
  });
  it("adds Stop on the inline rail beside the preview controls", () => {
    renderToolbar();
    const row = screen.getByTestId("studio-toolbar");
    const stop = screen.getByTestId("studio-stop-preview");
    expect(row.querySelector(':scope > [data-testid="studio-stop-preview"]')).toBe(stop);
  });

  it("keeps the preview actions that own their behavior", () => {
    renderToolbar();
    for (const testID of [
      "studio-attach-screenshot",
      "studio-run-tests",
      "studio-stop-preview",
      "studio-edit-commands",
      "studio-diagnose",
      "studio-expand-preview",
    ]) {
      expect(screen.getByTestId(testID)).toBeTruthy();
    }
  });

  it("no longer renders the previews picker or its services list", () => {
    renderToolbar();
    expect(screen.queryByTestId("workspace-preview-picker")).toBeNull();
    expect(screen.queryByTestId("workspace-scripts-button")).toBeNull();
  });

  it.each(["readFile", "createTerminal"] as const)(
    "keeps one Tests request while %s is pending across re-renders",
    async (stage) => {
      const read = deferred<typeof manifest>();
      const create = deferred<typeof created>();
      if (stage === "readFile") state.client.readFile.mockReturnValueOnce(read.promise);
      else state.client.createTerminal.mockReturnValueOnce(create.promise);
      const view = renderToolbar({ compact: stage === "createTerminal" });
      fireEvent.click(screen.getByTestId("studio-run-tests"));
      if (stage === "createTerminal") {
        await waitFor(() => expect(state.client.createTerminal).toHaveBeenCalledTimes(1));
      }
      expect(state.client.readFile).toHaveBeenCalledTimes(1);

      // Re-rendering while the request is pending must not allow a second request.
      view.rerenderToolbar();
      const pending = screen.getByRole("button", { name: "Run project tests" });
      expect((pending as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(pending);
      expect(state.client.readFile).toHaveBeenCalledTimes(1);
      expect(state.client.createTerminal).toHaveBeenCalledTimes(stage === "readFile" ? 0 : 1);

      await act(async () => {
        read.resolve(manifest);
        create.resolve(created);
      });
      await waitFor(() =>
        expect((screen.getByTestId("studio-run-tests") as HTMLButtonElement).disabled).toBe(false),
      );
      expect(state.client.readFile).toHaveBeenCalledTimes(1);
      expect(state.client.createTerminal).toHaveBeenCalledTimes(1);
      expect(state.client.getCheckoutDiff).toHaveBeenCalledTimes(1);
      expect(state.client.getCheckoutDiff).toHaveBeenCalledWith("/project", {
        mode: "uncommitted",
      });
      expect(state.client.createTerminal).toHaveBeenCalledWith("/project", "Tests", undefined, {
        command: "node",
        args: ["-e", expect.any(String), "a".repeat(32), "vitest-json", "test"],
        workspaceId: "workspace-1",
      });
      expect(
        useTestEvidenceStore.getState().records[
          testEvidenceKey({ serverId: "host-1", cwd: "/project", workspaceId: "workspace-1" })
        ]?.run,
      ).toEqual({
        runId: "a".repeat(32),
        terminalId: "tests-1",
        path: `.amble/review-evidence/${"a".repeat(32)}.json`,
      });
      expect(
        view.queryClient.getQueryData(buildTerminalsQueryKey("host-1", "/project", "workspace-1")),
      ).toMatchObject({ terminals: [{ id: "tests-1" }] });
      expect(state.toast.show).toHaveBeenCalledTimes(1);
      expect(state.toast.error).not.toHaveBeenCalled();

      // The guard releases on completion, so a later explicit run remains usable.
      fireEvent.click(screen.getByTestId("studio-run-tests"));
      await waitFor(() => expect(state.client.createTerminal).toHaveBeenCalledTimes(2));
      expect(state.client.readFile).toHaveBeenCalledTimes(2);
    },
  );
});
