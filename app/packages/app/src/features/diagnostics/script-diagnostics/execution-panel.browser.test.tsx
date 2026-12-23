import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { PaneProvider, type PaneContextValue } from "@/panels/pane-context";
import { workspaceRef } from "@/workspace/ref";
import { useSessionStore } from "@/stores/session-store";
import { scriptExecutionPanelRegistration } from "./execution-panel";
import { i18n as testI18n } from "@/i18n/i18next";

void testI18n;

const serverId = "script-diagnostics-browser";
const workspaceId = "workspace-a";
const executionId = "f3f87940-d294-42e3-bd3f-13c84d71f7a1";
const container = document.createElement("div");
container.style.cssText = "height:100vh; background:#fafafa";
document.body.append(container);
const root = createRoot(container);
const openTab = vi.fn();
const Panel = scriptExecutionPanelRegistration.component;
const target = { kind: "script_execution" as const, scriptName: "backend", executionId };
const pane: PaneContextValue = {
  workspace: workspaceRef(serverId, workspaceId),
  host: "main",
  tabId: "diagnostics-tab",
  target,
  openTab,
  openPreferredTarget: vi.fn(),
  closeCurrentTab: vi.fn(),
  retargetCurrentTab: vi.fn(),
  setCurrentTabState: vi.fn(),
  openFileInWorkspace: vi.fn(),
  openImportSheet: vi.fn(),
};

afterEach(() => {
  flushSync(() => root.render(null));
  useSessionStore.getState().clearSession(serverId);
  openTab.mockClear();
});
afterAll(() => {
  root.unmount();
  container.remove();
});

test("exit diagnostics loads the exact retained timeline and transcript", async () => {
  await page.viewport(390, 844);
  const previousExecutionId = "0a946845-42bb-4b77-ac8c-3a0a9e99dded";
  const getWorkspaceScriptExecution = vi.fn(async () => ({
    requestId: "request-1",
    workspaceId,
    scriptName: "backend",
    executionId,
    error: null,
    execution: {
      workspaceId,
      scriptName: "backend",
      executionId,
      type: "service" as const,
      lifecycle: "stopped" as const,
      terminalId: "closed-terminal",
      startedAt: 100,
      endedAt: 200,
      exitCode: 1,
      transcriptAvailable: true,
      transcriptTruncated: false,
      transcript: "npm failed",
      events: [
        { at: 100, kind: "started" as const, message: "Started" },
        { at: 200, kind: "stopped" as const, message: "Exit code 1" },
      ],
    },
  }));
  const listWorkspaceScriptExecutions = vi.fn(async () => ({
    requestId: "list-1",
    workspaceId,
    scriptName: "backend",
    error: null,
    executions: [
      {
        workspaceId,
        scriptName: "backend",
        executionId: previousExecutionId,
        type: "service" as const,
        lifecycle: "stopped" as const,
        terminalId: null,
        startedAt: 1,
        endedAt: 2,
        exitCode: 2,
        transcriptAvailable: true,
        transcriptTruncated: false,
      },
    ],
  }));
  const client = {
    getWorkspaceScriptExecution,
    listWorkspaceScriptExecutions,
  } as unknown as DaemonClient;
  useSessionStore.getState().initializeSession(serverId, client, 1);
  useSessionStore.getState().updateSessionServerInfo(serverId, {
    serverId,
    hostname: null,
    version: "test",
    features: { workspaceScriptExecutions: true },
  });
  flushSync(() =>
    root.render(
      <PaneProvider value={pane}>
        <Panel />
      </PaneProvider>,
    ),
  );
  await expect
    .element(page.getByTestId("script-execution-transcript"))
    .toHaveTextContent("npm failed");
  await expect
    .element(page.getByTestId("script-execution-timeline"))
    .toHaveTextContent("Exit code 1");
  expect(getWorkspaceScriptExecution).toHaveBeenCalledWith(workspaceId, "backend", executionId);
  await page.getByTestId("script-execution-history-toggle").click();
  await page.getByTestId(`script-execution-history-${previousExecutionId}`).click();
  expect(openTab).toHaveBeenCalledWith({
    kind: "script_execution",
    scriptName: "backend",
    executionId: previousExecutionId,
  });
  await expect
    .element(page.getByTestId("script-execution-transcript"))
    .toHaveTextContent("npm failed");
  await expect
    .element(page.getByTestId("script-execution-open-live-terminal"))
    .not.toBeInTheDocument();
  await page.screenshot({ path: ".vitest-screenshots/script-execution-wired-390.png" });
});
