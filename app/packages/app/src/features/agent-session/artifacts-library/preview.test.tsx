/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LibraryArtifactPreview } from "./preview";
import { collectLibraryArtifacts, streamFromArtifactPage, type ArtifactContext } from "./model";
import { timelinePage } from "./fixtures";
import { PREVIEW_RELAY_IDLE_TIMEOUT_MS } from "@/features/preview-lifecycle/preview-idle";

const resolve = vi.hoisted(() => vi.fn());
vi.mock("./resolve", () => ({ resolveLibraryArtifact: resolve }));
vi.mock("@/features/agent-session/agent-artifacts", () => ({
  AgentArtifactPreview: () => <div>Ready artifact</div>,
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => true,
  useHosts: () => [],
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
  useHostRuntimeSnapshot: () => ({
    client: {
      isConnected: true,
      getConnectionRoute: () => ({ type: "relay", endpoint: "relay.invalid" }),
      getConnectionState: () => ({ status: "connected" }),
      subscribeConnectionStatus: () => () => {},
    },
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    withUnistyles: (component: unknown) => component,
    StyleSheet: {
      create: (factory: unknown) => (typeof factory === "function" ? factory(lightTheme) : factory),
    },
  };
});
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: { children: ReactNode; onPress(): void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));

const context: ArtifactContext = {
  serverId: "host",
  serverName: "Computer",
  agentId: "agent",
  agentTitle: "Report",
  projectId: "project",
  projectName: "Project",
  workspaceId: "workspace",
  workspaceName: "Workspace",
  cwd: "/repo",
  archived: false,
};
const entry = collectLibraryArtifacts(context, streamFromArtifactPage(timelinePage()))[0];
const host = { serverId: "host", serverName: "Computer", client: null };
beforeEach(() => {
  resolve.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("closes a stalled artifact preview while its reader is still pending", () => {
  resolve.mockReturnValue(new Promise(() => {}));
  const close = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LibraryArtifactPreview host={host} entry={entry} onClose={close} />
    </QueryClientProvider>,
  );
  act(() => vi.advanceTimersByTime(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 1));
  expect(close).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(close).toHaveBeenCalledTimes(1);
});

it("retains denial recovery and lets a retry extend only the open artifact preview", async () => {
  resolve.mockRejectedValue(new Error("Denied"));
  const close = vi.fn();
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <LibraryArtifactPreview host={host} entry={entry} onClose={close} />
    </QueryClientProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  expect(view.getByText("artifactsLibrary.unavailable")).toBeTruthy();
  act(() => vi.advanceTimersByTime(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 60_000));
  fireEvent.pointerDown(view.getByRole("button"));
  await act(async () => {
    fireEvent.click(view.getByRole("button"));
  });
  expect(resolve).toHaveBeenCalledTimes(2);
  act(() => vi.advanceTimersByTime(60_000));
  expect(close).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 60_000));
  expect(close).toHaveBeenCalledTimes(1);
});
